// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  computePatternClipOutRects,
  formatPageNumber,
  layoutDocument,
  MeasurerHorizontalBreaker,
  MockFontMeasurer,
  paginateParagraphs,
  SAMPLE_EDITORIAL_HORIZONTAL,
  SAMPLE_NOTEBOOK_RULED,
  toChineseNumeral,
} from '../src/index.js';

describe('Stage 3 Horizontal Layouter & Deterministic Paginator', () => {
  it('breaks mixed CJK/Latin paragraphs with script fonts, CJK-Latin gap, kinsoku, and oversized word split', () => {
    const breaker = new MeasurerHorizontalBreaker(new MockFontMeasurer());
    const style = SAMPLE_EDITORIAL_HORIZONTAL.bodyStyle; // fontSize=20

    // CJK width = 20, Latin char = 11, gap = 0.22 * 20 = 4.4
    const lines = breaker.breakParagraph(
      '中文排版与Pretext引擎的结合，让排版非常轻快。「示例」Supercalifragilisticexpialidocious',
      160,
      style,
      {
        cjkLatinGapEm: 0.22,
        kinsoku: true,
        firstLineIndentPx: 20,
      },
    );

    expect(lines.length).toBeGreaterThan(2);
    // First line starts at indent 20
    expect(lines[0]?.runs[0]?.xOffset).toBe(20);
    // Last line marked as paragraph end
    expect(lines[lines.length - 1]?.isParagraphEnd).toBe(true);
    expect(lines[0]?.isParagraphEnd).toBe(false);

    // Ensure no line begins with prohibited closing punctuation when kinsoku is on
    for (const line of lines) {
      const firstText = line.runs[0]?.text ?? '';
      expect(firstText.startsWith('，')).toBe(false);
      expect(firstText.startsWith('。')).toBe(false);
    }
  });

  it('implements all 3 deterministic pagination strategies (greedy, paragraph, stanza)', () => {
    const makeLine = (text: string, isParagraphEnd: boolean) => ({
      runs: [
        {
          text,
          script: 'cjk' as const,
          fontFamily: 'Noto Serif SC',
          fontSize: 20,
          fontWeight: 400 as const,
          fontStyle: 'normal' as const,
          xOffset: 0,
          width: 100,
          baselineOffsetPx: 0,
        },
      ],
      width: 100,
      isParagraphEnd,
    });

    const paragraphs = [
      { stanzaIndex: 0, lines: [makeLine('P1-1', false), makeLine('P1-2', true)] },
      {
        stanzaIndex: 0,
        lines: [makeLine('P2-1', false), makeLine('P2-2', false), makeLine('P2-3', true)],
      },
      { stanzaIndex: 1, lines: [makeLine('P3-1', false), makeLine('P3-2', true)] },
    ];

    // Each page holds 4 lines (height=120, lineHeight=30, gaps=0)
    const baseOpts = {
      lineHeight: 30,
      paragraphGap: 0,
      stanzaGap: 0,
      minOrphanLines: 2,
      minWidowLines: 2,
      getPageRect: () => ({ x: 0, y: 0, width: 300, height: 120 }),
    };

    // Default product setting (minOrphanLines=1, minWidowLines=1): fills every line greedily
    // Page 0: P1 (2) + P2 first 2 lines = 4; Page 1: P2 last 1 line + P3 (2) = 3.
    const naturalGreedyPages = paginateParagraphs(paragraphs, {
      ...baseOpts,
      minOrphanLines: 1,
      minWidowLines: 1,
      strategy: 'greedy',
    });
    expect(naturalGreedyPages.map((p) => p.items.length)).toEqual([4, 3]);

    // Optional strict publication setting (minOrphanLines=2, minWidowLines=2) still works when opted in:
    // Page 0: P1 (2 lines); P2 (3 lines) would leave 1 widow -> moves to Page 1 (3 lines);
    // Page 1 has 1 slot left; P3 (2 lines) triggers orphan guard -> moves to Page 2 (2 lines).
    const guardedGreedyPages = paginateParagraphs(paragraphs, { ...baseOpts, strategy: 'greedy' });
    expect(guardedGreedyPages.map((p) => p.items.length)).toEqual([2, 3, 2]);
  });

  it('keeps paragraphs intact under paragraph strategy and stanzas intact under stanza strategy', () => {
    const mkLine = (t: string, end: boolean) => ({
      runs: [
        {
          text: t,
          script: 'cjk' as const,
          fontFamily: 'Noto Serif SC',
          fontSize: 20,
          fontWeight: 400 as const,
          fontStyle: 'normal' as const,
          xOffset: 0,
          width: 100,
          baselineOffsetPx: 0,
        },
      ],
      width: 100,
      isParagraphEnd: end,
    });

    const paras = [
      { stanzaIndex: 0, lines: [mkLine('A1', false), mkLine('A2', true)] },
      { stanzaIndex: 0, lines: [mkLine('B1', false), mkLine('B2', false), mkLine('B3', true)] },
      { stanzaIndex: 1, lines: [mkLine('C1', false), mkLine('C2', true)] },
      { stanzaIndex: 1, lines: [mkLine('D1', false), mkLine('D2', true)] },
    ];

    const opts = {
      lineHeight: 25,
      paragraphGap: 0,
      stanzaGap: 0,
      minOrphanLines: 2,
      minWidowLines: 2,
      getPageRect: () => ({ x: 0, y: 0, width: 300, height: 100 }), // fits 4 lines per page
    };

    // paragraph: A (2) on p0; B (3) won't fit -> p1; C (2) won't fit with B -> p2; D (2) fits with C -> p2
    const paraPages = paginateParagraphs(paras, { ...opts, strategy: 'paragraph' });
    expect(paraPages.map((p) => p.items.length)).toEqual([2, 3, 4]);

    // stanza: stanza 0 has 5 lines (exceeds 4 -> falls back gracefully across p0/p1),
    // stanza 1 has 4 lines -> starts cleanly on its own page!
    const stanzaPages = paginateParagraphs(paras, { ...opts, strategy: 'stanza' });
    expect(stanzaPages.length).toBeGreaterThanOrEqual(2);
    const lastPageTexts = stanzaPages[stanzaPages.length - 1]?.items.map(
      (i) => i.line.runs[0]?.text,
    );
    expect(lastPageTexts).toEqual(['C1', 'C2', 'D1', 'D2']);
  });

  it('formats all orthogonal page number format x numeral combinations, custom patterns, and Chinese numerals > 10 accurately', () => {
    // Arabic & Roman built-in defaults
    expect(formatPageNumber(0, 3, 'current')).toBe('1');
    expect(formatPageNumber(1, 3, 'current-total', 'arabic')).toBe('2 / 3');
    expect(formatPageNumber(3, 5, 'current', 'roman')).toBe('IV');
    expect(formatPageNumber(1, 4, 'current-total', 'roman')).toBe('II / IV');

    // Chinese built-in defaults (natural idioms: "一" vs "第一页，共二页")
    expect(formatPageNumber(0, 5, 'current', 'chinese')).toBe('一');
    expect(formatPageNumber(0, 2, 'current-total', 'chinese')).toBe('第一页，共二页');
    expect(formatPageNumber(9, 12, 'current-total', 'chinese')).toBe('第十页，共十二页');
    expect(formatPageNumber(19, 25, 'current-total', 'chinese')).toBe('第二十页，共二十五页');

    // Custom pattern templates ({current}, {total})
    expect(formatPageNumber(0, 5, 'current', 'chinese', '第{current}页')).toBe('第一页');
    expect(formatPageNumber(2, 5, 'current', 'chinese', '〔{current}〕')).toBe('〔三〕');
    expect(
      formatPageNumber(1, 4, 'current-total', 'arabic', '第 {current} 页 / 共 {total} 页'),
    ).toBe('第 2 页 / 共 4 页');
    expect(formatPageNumber(0, 3, 'current-total', 'arabic', 'Page {current} of {total}')).toBe(
      'Page 1 of 3',
    );

    // Thorough Chinese numeral coverage including 10, 11..19, 20..99, 100..999
    expect(toChineseNumeral(1)).toBe('一');
    expect(toChineseNumeral(9)).toBe('九');
    expect(toChineseNumeral(10)).toBe('十');
    expect(toChineseNumeral(11)).toBe('十一');
    expect(toChineseNumeral(12)).toBe('十二');
    expect(toChineseNumeral(19)).toBe('十九');
    expect(toChineseNumeral(20)).toBe('二十');
    expect(toChineseNumeral(21)).toBe('二十一');
    expect(toChineseNumeral(30)).toBe('三十');
    expect(toChineseNumeral(99)).toBe('九十九');
    expect(toChineseNumeral(100)).toBe('一百');
    expect(toChineseNumeral(101)).toBe('一百零一');
    expect(toChineseNumeral(109)).toBe('一百零九');
    expect(toChineseNumeral(110)).toBe('一百一十');
    expect(toChineseNumeral(111)).toBe('一百一十一');
    expect(toChineseNumeral(119)).toBe('一百一十九');
    expect(toChineseNumeral(120)).toBe('一百二十');
    expect(toChineseNumeral(205)).toBe('二百零五');
    expect(toChineseNumeral(999)).toBe('九百九十九');
    expect(toChineseNumeral(1000)).toBe('1000');
  });

  it('produces complete multi-page DocumentRenderIR for horizontal and notebook templates', () => {
    const longBody = Array.from(
      { length: 14 },
      (_, idx) =>
        `第${idx + 1}段：小纸头 xiaozhitou 是一款轻量级中西文混排图文卡片引擎，支持小红书 3:4、Instagram 4:5 与朋友圈 1:1 等多种画布比例。`,
    ).join('\n\n');

    const doc = layoutDocument({
      template: SAMPLE_NOTEBOOK_RULED,
      aspectRatio: '3:4',
      title: '小纸头 MVP 排版测试',
      body: longBody,
      measurer: new MockFontMeasurer(),
    });

    expect(doc.templateId).toBe(SAMPLE_NOTEBOOK_RULED.id);
    expect(doc.aspectRatio).toBe('3:4');
    expect(doc.pages.length).toBeGreaterThanOrEqual(2);

    const page0 = doc.pages[0];
    const page1 = doc.pages[1];
    expect(page0?.logicalWidth).toBe(540);
    expect(page0?.logicalHeight).toBe(720);

    // Page 0 emits notebook-polaroid-right and clips paper-pattern cleanly around the emitted image
    expect(page0?.commands.some((c) => c.type === 'background')).toBe(true);
    expect(
      page0?.commands.some((c) => c.type === 'image' && c.id === 'notebook-polaroid-right'),
    ).toBe(true);
    const pattern0 = page0?.commands.find((c) => c.type === 'paper-pattern');
    expect(pattern0?.type).toBe('paper-pattern');
    if (pattern0?.type === 'paper-pattern') {
      expect(pattern0.clipOutRects).toEqual([{ x: 342, y: 130, width: 156, height: 184 }]);
    }
    expect(page0?.commands.some((c) => c.type === 'text-run' && c.role === 'title')).toBe(true);
    expect(page0?.commands.some((c) => c.type === 'text-run' && c.role === 'page-number')).toBe(
      true,
    );

    // Regression invariant: every body line across all paragraphs and all pages stays strictly
    // phase-locked to the ruled-horizontal pattern spacing (zero cumulative vertical drift!)
    for (const page of doc.pages) {
      const pattern = page.commands.find((c) => c.type === 'paper-pattern');
      expect(pattern?.type).toBe('paper-pattern');
      if (pattern?.type !== 'paper-pattern' || pattern.pattern.type !== 'ruled-horizontal') {
        throw new Error('Expected ruled-horizontal paper pattern');
      }
      const spacing = pattern.pattern.spacing;
      const firstLineY = pattern.region.y + (pattern.pattern.offsetY ?? spacing);
      const cjkBodyRuns = page.commands.filter(
        (c) => c.type === 'text-run' && c.role === 'body' && c.fontFamily === 'LXGW WenKai',
      );
      expect(cjkBodyRuns.length).toBeGreaterThan(0);

      let expectedPhase: number | undefined;
      for (const run of cjkBodyRuns) {
        if (run.type !== 'text-run') continue;
        // Distance from this line's baseline to the ruled line immediately below it
        const delta = (((firstLineY - run.y) % spacing) + spacing) % spacing;
        if (expectedPhase === undefined) {
          expectedPhase = delta;
        } else {
          expect(Math.abs(delta - expectedPhase)).toBeLessThan(0.001);
        }
      }
    }

    // Direct unit check on computePatternClipOutRects: only clips emitted non-overlay images
    const notebook34Imgs = SAMPLE_NOTEBOOK_RULED.layouts['3:4']?.foregroundImages ?? [];
    expect(computePatternClipOutRects(notebook34Imgs, new Set(), 0, 2)).toEqual([]);
    const clippedWhenEmitted = computePatternClipOutRects(
      notebook34Imgs,
      new Set(['notebook-polaroid-right']),
      0,
      2,
    );
    expect(clippedWhenEmitted).toEqual([{ x: 342, y: 130, width: 156, height: 184 }]);
    // pageScope='first' does not clip page 1
    expect(
      computePatternClipOutRects(notebook34Imgs, new Set(['notebook-polaroid-right']), 1, 2),
    ).toEqual([]);

    // Page 1 has no title and reclaims top space (first body run sits higher than page 0 body)
    expect(page1?.commands.some((c) => c.type === 'text-run' && c.role === 'title')).toBe(false);
    const firstBodyP0 = page0?.commands.find((c) => c.type === 'text-run' && c.role === 'body');
    const firstBodyP1 = page1?.commands.find((c) => c.type === 'text-run' && c.role === 'body');
    if (firstBodyP0?.type === 'text-run' && firstBodyP1?.type === 'text-run') {
      expect(firstBodyP1.y).toBeLessThan(firstBodyP0.y);
    }
  });

  it('rejects unsupported aspect ratios cleanly in layoutDocument', () => {
    expect(() =>
      layoutDocument({
        template: SAMPLE_EDITORIAL_HORIZONTAL,
        aspectRatio: '9:16',
        title: 'Test',
        body: 'Hello',
        measurer: new MockFontMeasurer(),
      }),
    ).toThrow(/does not support aspect ratio/);
  });
});
