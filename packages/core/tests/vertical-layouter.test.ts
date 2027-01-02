// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  ALL_VERTICAL_PUNCT_CHARS,
  collectTemplateFontRequests,
  getVerticalColumnMetrics,
  isTateChuYokoCandidate,
  layoutDocument,
  layoutVerticalPages,
  MockFontMeasurer,
  renderPageToCanvas,
  resolveVerticalPageGeometry,
  resolveVerticalPunctuation,
  SAMPLE_VERTICAL_POETRY,
  splitIntoParagraphs,
  type TemplateSchema,
  VERTICAL_PUNCTUATION_TABLE,
  type VerticalBodyLayout,
} from '../src/index.js';

function getVerticalConfig(tpl: TemplateSchema): VerticalBodyLayout {
  if (tpl.bodyLayout.mode !== 'vertical') {
    throw new Error('Expected vertical template');
  }
  return tpl.bodyLayout;
}

describe('Vertical Punctuation Mapping & Regional Positioning (v0.0.5)', () => {
  it('provides ~35+ vertical punctuation mappings with traditional-center vs mainland positioning and 90° fallback', () => {
    expect(Object.keys(VERTICAL_PUNCTUATION_TABLE).length).toBeGreaterThanOrEqual(35);
    expect(ALL_VERTICAL_PUNCT_CHARS).toContain('︽');
    expect(ALL_VERTICAL_PUNCT_CHARS).toContain('︾');
    expect(ALL_VERTICAL_PUNCT_CHARS).toContain('﹁');
    expect(ALL_VERTICAL_PUNCT_CHARS).toContain('﹂');
    expect(ALL_VERTICAL_PUNCT_CHARS).toContain('︱');
    expect(ALL_VERTICAL_PUNCT_CHARS).toContain('︙');

    // Brackets & double marks with native vertical glyph support
    expect(resolveVerticalPunctuation('《', 'traditional-center', true)).toEqual({
      glyphs: ['︽'],
      rotate90: false,
      dxEm: 0,
      dyEm: 0,
    });
    expect(resolveVerticalPunctuation('——', 'traditional-center', true)).toEqual({
      glyphs: ['︱', '︱'],
      rotate90: false,
      dxEm: 0,
      dyEm: 0,
    });
    expect(resolveVerticalPunctuation('……', 'mainland', true)).toEqual({
      glyphs: ['︙', '︙'],
      rotate90: false,
      dxEm: 0,
      dyEm: 0,
    });

    // Regional style differences for pause marks (，。、)
    const twComma = resolveVerticalPunctuation('，', 'traditional-center', true);
    const cnComma = resolveVerticalPunctuation('，', 'mainland', true);
    expect(twComma?.glyphs).toEqual(['︐']);
    expect(twComma?.dxEm).toBe(0);
    expect(cnComma?.glyphs).toEqual(['，']);
    expect((cnComma?.dxEm ?? 0) > 0.3).toBe(true);
    expect((cnComma?.dyEm ?? 0) < -0.3).toBe(true);

    // Missing vertical glyph fallback rotates brackets/dashes 90° clockwise and offsets pause marks
    const fallbackBracket = resolveVerticalPunctuation('《', 'traditional-center', false);
    expect(fallbackBracket?.rotate90).toBe(true);
    expect(fallbackBracket?.glyphs).toEqual(['《']);

    const fallbackQuote = resolveVerticalPunctuation('“', 'traditional-center', false);
    expect(fallbackQuote?.rotate90).toBe(true);
    expect(fallbackQuote?.glyphs).toEqual(['「']);

    const fallbackPeriod = resolveVerticalPunctuation('。', 'traditional-center', false);
    expect(fallbackPeriod?.rotate90).toBe(false);
    expect((fallbackPeriod?.dxEm ?? 0) > 0).toBe(true);
    expect((fallbackPeriod?.dyEm ?? 0) < 0).toBe(true);

    // WebFont loader preloads vertical presentation form characters for vertical templates
    const reqs = collectTemplateFontRequests(SAMPLE_VERTICAL_POETRY, '3:4', '靜夜思', '床前明月光');
    expect(reqs.some((r) => r.sampleText.includes('︽') && r.sampleText.includes('︙'))).toBe(true);
  });
});

describe('VerticalLayouter (v0.0.5 Traditional Poetry & Vertical-RL English)', () => {
  it('lays out columns right-to-left aligned to ruled-vertical lanes and reclaims top space on continuation pages', () => {
    const vCfg = getVerticalConfig(SAMPLE_VERTICAL_POETRY);
    const l34 = SAMPLE_VERTICAL_POETRY.layouts['3:4'];
    if (!l34) throw new Error('Expected 3:4 layout');

    const g0 = resolveVerticalPageGeometry(l34, vCfg, SAMPLE_VERTICAL_POETRY.bodyStyle, 0);
    const g1 = resolveVerticalPageGeometry(l34, vCfg, SAMPLE_VERTICAL_POETRY.bodyStyle, 1);

    expect(g0.columnStep).toBe(52); // 32 + 20 = exact ruled-vertical spacing
    expect(g0.cols).toBe(8);
    expect(g1.bodyRect.y).toBeLessThan(g0.bodyRect.y);
    expect(g1.bodyRect.height).toBeGreaterThan(g0.bodyRect.height);

    const col0 = getVerticalColumnMetrics(g0, 0);
    const col1 = getVerticalColumnMetrics(g0, 1);
    expect(col0.centerX - col1.centerX).toBe(52);
    expect(col0.right).toBe(l34.bodyBounds.x + l34.bodyBounds.width);
  });

  it('handles sideways, tate-chu-yoko, upright English orientations and ultra-long English words', () => {
    expect(isTateChuYokoCandidate('2026')).toBe(true);
    expect(isTateChuYokoCandidate('AI')).toBe(true);
    expect(isTateChuYokoCandidate('No.1')).toBe(true);
    expect(isTateChuYokoCandidate('3:4')).toBe(true);
    expect(isTateChuYokoCandidate('TypeScript')).toBe(false);
    expect(isTateChuYokoCandidate('Poetry')).toBe(false);

    const measurer = new MockFontMeasurer();
    const l34 = SAMPLE_VERTICAL_POETRY.layouts['3:4'];
    if (!l34) throw new Error('Expected 3:4 layout');
    const baseCfg = getVerticalConfig(SAMPLE_VERTICAL_POETRY);

    // 1. tate-chu-yoko: "2026" & "AI" upright horizontal with scaleX compression; "TypeScript" rotated 90°
    const tcyPages = layoutVerticalPages(
      splitIntoParagraphs('二零二六 2026 AI 與 TypeScript 詩箋。'),
      {
        aspectLayout: { ...l34, foregroundImages: [] },
        verticalCfg: { ...baseCfg, englishOrientation: 'tate-chu-yoko' },
        bodyStyle: SAMPLE_VERTICAL_POETRY.bodyStyle,
        strategy: 'greedy',
        measurer,
      },
    );
    const tcyItems = tcyPages[0]?.items ?? [];
    const yr = tcyItems.find((i) => i.text === '2026');
    const ai = tcyItems.find((i) => i.text === 'AI');
    const ts = tcyItems.find((i) => i.text === 'TypeScript');
    expect(yr?.kind).toBe('latin-tcy');
    expect(yr?.rotationRad).toBeUndefined();
    expect((yr?.scaleX ?? 1) < 1).toBe(true); // 4 digits squeezed cleanly inside 1 column
    expect(ai?.kind).toBe('latin-tcy');
    expect(ts?.kind).toBe('latin-sideways');
    expect(ts?.rotationRad).toBeCloseTo(Math.PI / 2, 5);

    // 2. sideways: ALL Latin words rotated 90°, ultra-long word splits cleanly across columns
    const ultraLong = 'SupercalifragilisticexpialidociousVerticalOverflowWordCheck';
    const sidePages = layoutVerticalPages(splitIntoParagraphs(`詩 2026 ${ultraLong}`), {
      aspectLayout: { ...l34, foregroundImages: [] },
      verticalCfg: { ...baseCfg, englishOrientation: 'sideways' },
      bodyStyle: SAMPLE_VERTICAL_POETRY.bodyStyle,
      strategy: 'greedy',
      measurer,
    });
    const sideLatin = sidePages.flatMap((p) => p.items).filter((i) => i.script === 'latin');
    expect(sideLatin.every((i) => i.kind === 'latin-sideways')).toBe(true);
    expect(
      sideLatin
        .filter((i) => i.text !== '2026')
        .map((i) => i.text)
        .join(''),
    ).toBe(ultraLong);
    expect(sideLatin.length).toBeGreaterThanOrEqual(3);

    // 3. upright: letters stacked vertically one per cell along column
    const uprightPages = layoutVerticalPages(splitIntoParagraphs('詩 AI'), {
      aspectLayout: { ...l34, foregroundImages: [] },
      verticalCfg: { ...baseCfg, englishOrientation: 'upright' },
      bodyStyle: SAMPLE_VERTICAL_POETRY.bodyStyle,
      strategy: 'greedy',
      measurer,
    });
    const uprightLatin = uprightPages[0]?.items.filter((i) => i.kind === 'latin-upright') ?? [];
    expect(uprightLatin.map((i) => i.text)).toEqual(['A', 'I']);
    expect((uprightLatin[1]?.y ?? 0) > (uprightLatin[0]?.y ?? 0)).toBe(true);
  });

  it('keeps poetry stanzas whole across pages, supports poetryAlign center, and skips whole columns for skip images', () => {
    const measurer = new MockFontMeasurer();
    const poem = [
      '床前明月光，',
      '疑是地上霜。',
      '舉頭望明月，',
      '低頭思故鄉。',
      '',
      '春眠不覺曉，',
      '處處聞啼鳥。',
      '夜來風雨聲，',
      '花落知多少。',
      '',
      '白日依山盡，',
      '黃河入海流。',
      '欲窮千里目，',
      '更上一層樓。',
    ].join('\n');

    // 8 columns per page on 3:4: stanza 0 takes 4 cols; stanza 1 needs 1 spacer + 4 cols = 5 cols > 4 remaining -> stanza 1 moves intact to page 1!
    const doc = layoutDocument({
      template: SAMPLE_VERTICAL_POETRY,
      aspectRatio: '3:4',
      title: '唐詩三首 · 豎排詩箋',
      body: poem,
      measurer,
    });

    expect(doc.pages.length).toBe(3);
    // Page 0 has only stanza 0 ("床前明月光" ... "低頭思故鄉")
    const p0Text = doc.pages[0]?.commands
      .filter((c) => c.type === 'text-run' && c.role === 'body')
      .map((c) => (c.type === 'text-run' ? c.text : ''))
      .join('');
    expect(p0Text).toContain('床前明月光');
    expect(p0Text).toContain('低頭思故鄉');
    expect(p0Text).not.toContain('春眠不覺曉');

    // Page 1 has stanza 1 intact
    const p1Text = doc.pages[1]?.commands
      .filter((c) => c.type === 'text-run' && c.role === 'body')
      .map((c) => (c.type === 'text-run' ? c.text : ''))
      .join('');
    expect(p1Text).toContain('春眠不覺曉');
    expect(p1Text).toContain('花落知多少');
    expect(p1Text).not.toContain('白日依山盡');

    // Verify poetryAlign: 'center' shifts verses down uniformly while keeping top edges aligned
    const centeredTpl: TemplateSchema = {
      ...structuredClone(SAMPLE_VERTICAL_POETRY),
      bodyLayout: {
        ...getVerticalConfig(SAMPLE_VERTICAL_POETRY),
        poetryAlign: 'center',
      },
    };
    const topDoc = layoutDocument({
      template: SAMPLE_VERTICAL_POETRY,
      aspectRatio: '3:4',
      title: '靜夜思',
      body: '床前明月光，\n疑是地上霜。',
      measurer,
    });
    const centerDoc = layoutDocument({
      template: centeredTpl,
      aspectRatio: '3:4',
      title: '靜夜思',
      body: '床前明月光，\n疑是地上霜。',
      measurer,
    });
    const topFirstCmd = topDoc.pages[0]?.commands.find(
      (c) => c.type === 'text-run' && c.role === 'body',
    );
    const centerFirstCmd = centerDoc.pages[0]?.commands.find(
      (c) => c.type === 'text-run' && c.role === 'body',
    );
    const topFirstY = topFirstCmd?.type === 'text-run' ? topFirstCmd.y : 0;
    const centerFirstY = centerFirstCmd?.type === 'text-run' ? centerFirstCmd.y : 0;
    expect(centerFirstY).toBeGreaterThan(topFirstY + 100);

    // Whole-column skip foreground image skips colliding columns cleanly
    const l34 = SAMPLE_VERTICAL_POETRY.layouts['3:4'];
    if (!l34) throw new Error('Expected 3:4 layout');
    const skipPages = layoutVerticalPages(splitIntoParagraphs('第一列\n第二列\n第三列\n第四列'), {
      aspectLayout: {
        ...l34,
        foregroundImages: [
          {
            id: 'skip-col-img',
            source: { type: 'single', src: '/assets/samples/editorial-botanical.svg' },
            pageScope: 'first',
            // Covers columns 1 & 2 (x around 340..430)
            renderRect: { x: 350, y: 200, width: 76, height: 260 },
            interaction: 'skip',
            margin: 4,
          },
        ],
      },
      verticalCfg: getVerticalConfig(SAMPLE_VERTICAL_POETRY),
      bodyStyle: SAMPLE_VERTICAL_POETRY.bodyStyle,
      strategy: 'greedy',
      measurer,
    });
    expect(skipPages[0]?.skippedColumns).toEqual([1, 2]);
    const usedCols = new Set(skipPages[0]?.items.map((i) => i.colIndex));
    expect(usedCols.has(1)).toBe(false);
    expect(usedCols.has(2)).toBe(false);
    expect(usedCols.has(0)).toBe(true);
    expect(usedCols.has(3)).toBe(true);

    // Render onto mock Canvas 2D and verify rotate/scale transforms execute cleanly
    const mixedDoc = layoutDocument({
      template: SAMPLE_VERTICAL_POETRY,
      aspectRatio: '3:4',
      title: '詩箋',
      body: '《月白》2026 與 TypeScript 詩。',
      measurer,
    });
    const ops: string[] = [];
    const mockCtx = {
      lineCap: 'butt',
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 1,
      font: '',
      textBaseline: '',
      textAlign: '',
      lineJoin: '',
      miterLimit: 10,
      globalAlpha: 1,
      setTransform: () => ops.push('setTransform'),
      clearRect: () => ops.push('clearRect'),
      fillRect: () => ops.push('fillRect'),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      save: () => ops.push('save'),
      restore: () => ops.push('restore'),
      translate: () => ops.push('translate'),
      rotate: () => ops.push('rotate'),
      scale: () => ops.push('scale'),
      beginPath: () => ops.push('beginPath'),
      moveTo: () => ops.push('moveTo'),
      lineTo: () => ops.push('lineTo'),
      stroke: () => ops.push('stroke'),
      fillText: () => ops.push('fillText'),
      strokeText: () => ops.push('strokeText'),
      rect: () => ops.push('rect'),
      clip: () => ops.push('clip'),
      drawImage: () => ops.push('drawImage'),
    };
    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: () => mockCtx,
    } as unknown as HTMLCanvasElement;

    if (mixedDoc.pages[0]) {
      renderPageToCanvas(mixedDoc.pages[0], mockCanvas, { scale: 2 });
    }
    expect(ops).toContain('rotate');
    expect(ops).toContain('scale');
    expect(ops).toContain('fillText');
  });
});
