// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  layoutDocument,
  MockFontMeasurer,
  SAMPLE_EDITORIAL_HORIZONTAL,
  SAMPLE_MANUSCRIPT_GRID,
  SAMPLE_NOTEBOOK_RULED,
  SAMPLE_VERTICAL_POETRY,
  type TemplateSchema,
} from '../src/index.js';

const SNAPSHOT_TITLE = '图文绕排与 CLREQ 样张';
const SNAPSHOT_BODY = `《小纸头》在 v0.0.3 中实现了贴边单侧绕图（矩形、圆形与凸多边形）、跳过所在行以及文字覆盖图片三种图文混排模式。

当正文遇到左侧或右侧的前景插画时，每一行都会动态计算可用槽位，在保证中文避头尾禁则与连续标点挤压（如《宋词》，“月白风清”）的同时，让英文单词 Pretext 与 Canvas 2D 自然混排，不出现碎片窄栏。`;

function summarizeIR(doc: ReturnType<typeof layoutDocument>) {
  return {
    templateId: doc.templateId,
    aspectRatio: doc.aspectRatio,
    pageCount: doc.pages.length,
    pages: doc.pages.map((p) => ({
      pageIndex: p.pageIndex,
      images: p.commands
        .filter((c) => c.type === 'image')
        .map((c) => (c.type === 'image' ? { id: c.id, rect: c.rect, fit: c.fit } : null)),
      patternClipOuts: p.commands
        .filter((c) => c.type === 'paper-pattern')
        .map((c) => (c.type === 'paper-pattern' ? c.clipOutRects : null)),
      bodyLines: Array.from(
        p.commands
          .filter((c) => c.type === 'text-run' && c.role === 'body')
          .reduce((map, cmd) => {
            if (cmd.type !== 'text-run') return map;
            const key = Math.round(cmd.y * 10) / 10;
            const prev = map.get(key) ?? { minX: cmd.x, text: '' };
            prev.minX = Math.min(prev.minX, cmd.x);
            prev.text += cmd.text;
            map.set(key, prev);
            return map;
          }, new Map<number, { minX: number; text: string }>()),
      ).map(([y, v]) => ({ y, minX: Math.round(v.minX * 10) / 10, text: v.text })),
    })),
  };
}

describe('PageRenderIR deterministic snapshots for wrap, skip, and overlay (v0.0.3)', () => {
  it('wraps text smoothly to the right of left-anchored editorial botanical image', () => {
    const doc = layoutDocument({
      template: SAMPLE_EDITORIAL_HORIZONTAL,
      aspectRatio: '3:4',
      title: SNAPSHOT_TITLE,
      body: SNAPSHOT_BODY,
      measurer: new MockFontMeasurer(),
    });

    const summary = summarizeIR(doc);
    expect(summary.pages[0]?.images).toEqual([
      {
        id: 'editorial-sticker-left',
        rect: { x: 40, y: 152, width: 144, height: 180 },
        fit: 'cover',
      },
    ]);

    // Lines beside the left image (y in ~152..346) start at x = 198 (40 + 144 + 14);
    // lines below y > 346 expand back to full width starting at x = 40!
    const wrappedLines = summary.pages[0]?.bodyLines.filter((l) => l.minX > 150) ?? [];
    const fullWidthLines = summary.pages[0]?.bodyLines.filter((l) => l.minX < 50) ?? [];
    expect(wrappedLines.length).toBeGreaterThanOrEqual(4);
    expect(fullWidthLines.length).toBeGreaterThanOrEqual(1);
    expect(summary).toMatchSnapshot();
  });

  it('skips image rows cleanly under skip mode while keeping lined-notebook phase alignment', () => {
    const tpl: TemplateSchema = structuredClone(SAMPLE_NOTEBOOK_RULED);
    const l34 = tpl.layouts['3:4'];
    if (!l34?.foregroundImages[0]) throw new Error('expected notebook 3:4 image');

    const skipTemplate: TemplateSchema = {
      ...tpl,
      layouts: {
        ...tpl.layouts,
        '3:4': {
          ...l34,
          foregroundImages: [
            {
              ...l34.foregroundImages[0],
              interaction: 'skip',
              wrapSide: undefined,
            },
          ],
        },
      },
    };

    const doc = layoutDocument({
      template: skipTemplate,
      aspectRatio: '3:4',
      title: SNAPSHOT_TITLE,
      body: SNAPSHOT_BODY,
      measurer: new MockFontMeasurer(),
    });

    const summary = summarizeIR(doc);
    // No body line baseline falls inside the skipped image vertical band (130..314)
    const lines = summary.pages[0]?.bodyLines ?? [];
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line.y < 130 || line.y > 314).toBe(true);
    }
    // Ruled-horizontal pattern still punches out the emitted image rect
    expect(summary.pages[0]?.patternClipOuts).toEqual([
      [{ x: 342, y: 130, width: 156, height: 184 }],
    ]);
    expect(summary).toMatchSnapshot();
  });

  it('renders text over overlay foreground image without shrinking text width or clipping pattern', () => {
    const tpl: TemplateSchema = structuredClone(SAMPLE_NOTEBOOK_RULED);
    const l34 = tpl.layouts['3:4'];
    if (!l34?.foregroundImages[0]) throw new Error('expected notebook 3:4 image');

    const overlayTemplate: TemplateSchema = {
      ...tpl,
      layouts: {
        ...tpl.layouts,
        '3:4': {
          ...l34,
          foregroundImages: [
            {
              ...l34.foregroundImages[0],
              interaction: 'overlay',
              wrapSide: undefined,
              opacity: 0.25,
            },
          ],
        },
      },
    };

    const doc = layoutDocument({
      template: overlayTemplate,
      aspectRatio: '3:4',
      title: SNAPSHOT_TITLE,
      body: SNAPSHOT_BODY,
      measurer: new MockFontMeasurer(),
    });

    const summary = summarizeIR(doc);
    // Overlay image does NOT punch a hole in paperPattern
    expect(summary.pages[0]?.patternClipOuts).toEqual([[]]);
    // Body lines start right at top of bodyBounds (no skipped gap)
    expect((summary.pages[0]?.bodyLines[0]?.y ?? 999) < 160).toBe(true);
    expect(summary).toMatchSnapshot();
  });

  it('matches manuscript grid pagination snapshot with English cross-cell, hanging punct and last-page stamp cutout', () => {
    const gridBody = `一二三四五六七八九十甲乙丙》，中文稿纸遇到英文专有名词 TypeScript 与 Pretext 时跨格连续排版——不拆散单词，也不留尴尬竖线。

第二段首行自动空两格：在 3:4 原稿纸上，每行 15 格、每页 13 行，尾页右下角自动为红泥印章留出 3×3 整数网格块，页脚以「第一页，共二页」自然收尾。

第三段测试跨页续排：当文字进入第二页时，顶部自然回收标题区空间（从 13 行增至 14 行），且底部基线与右下角印章位置依然严丝合缝对齐，保证多图导出观感高度统一。`;

    const doc = layoutDocument({
      template: SAMPLE_MANUSCRIPT_GRID,
      aspectRatio: '3:4',
      title: '绿格原稿纸 · 快照',
      body: gridBody,
      measurer: new MockFontMeasurer(),
    });

    const gridSummary = {
      templateId: doc.templateId,
      aspectRatio: doc.aspectRatio,
      pageCount: doc.pages.length,
      pages: doc.pages.map((p) => {
        const gridCmd = p.commands.find((c) => c.type === 'grid-lines');
        const footer = p.commands
          .filter((c) => c.type === 'text-run' && c.role === 'page-number')
          .map((c) => (c.type === 'text-run' ? c.text : ''))
          .join('');
        return {
          pageIndex: p.pageIndex,
          gridSegmentCount: gridCmd?.type === 'grid-lines' ? gridCmd.segments.length : 0,
          images: p.commands
            .filter((c) => c.type === 'image')
            .map((c) => (c.type === 'image' ? { id: c.id, rect: c.rect } : null)),
          footer,
          bodyRows: Array.from(
            p.commands
              .filter((c) => c.type === 'text-run' && c.role === 'body')
              .reduce((map, cmd) => {
                if (cmd.type !== 'text-run') return map;
                const key = Math.round(cmd.y * 10) / 10;
                const prev = map.get(key) ?? { minX: cmd.x, maxX: cmd.x, text: '' };
                prev.minX = Math.min(prev.minX, cmd.x);
                prev.maxX = Math.max(prev.maxX, cmd.x);
                prev.text += cmd.text;
                map.set(key, prev);
                return map;
              }, new Map<number, { minX: number; maxX: number; text: string }>()),
          ).map(([y, v]) => ({
            y,
            minX: Math.round(v.minX * 10) / 10,
            maxX: Math.round(v.maxX * 10) / 10,
            text: v.text,
          })),
        };
      }),
    };

    expect(gridSummary.pageCount).toBeGreaterThanOrEqual(1);
    expect(gridSummary).toMatchSnapshot();
  });

  it('matches vertical poetry IR snapshot with vertical-rl columns, vertical punctuation, tate-chu-yoko and sideways English', () => {
    const poemBody = [
      '《靜夜思》——李白',
      '床前明月光，',
      '疑是地上霜。',
      '舉頭望明月，',
      '低頭思故鄉。',
      '',
      '乙巳 2026 「小紙頭」',
      '與 TypeScript 詩箋！',
    ].join('\n');

    const doc = layoutDocument({
      template: SAMPLE_VERTICAL_POETRY,
      aspectRatio: '3:4',
      title: '月白詩箋 · 豎排',
      body: poemBody,
      measurer: new MockFontMeasurer(),
    });

    const verticalSummary = {
      templateId: doc.templateId,
      aspectRatio: doc.aspectRatio,
      pageCount: doc.pages.length,
      pages: doc.pages.map((p) => {
        const footer = p.commands
          .filter((c) => c.type === 'text-run' && c.role === 'page-number')
          .map((c) => (c.type === 'text-run' ? c.text : ''))
          .join('');
        return {
          pageIndex: p.pageIndex,
          footer,
          images: p.commands
            .filter((c) => c.type === 'image')
            .map((c) => (c.type === 'image' ? { id: c.id, opacity: c.opacity } : null)),
          bodyRuns: p.commands
            .filter((c) => c.type === 'text-run' && c.role === 'body')
            .map((c) =>
              c.type === 'text-run'
                ? {
                    text: c.text,
                    x: Math.round(c.x * 10) / 10,
                    y: Math.round(c.y * 10) / 10,
                    ...(c.rotationRad
                      ? { rotDeg: Math.round((c.rotationRad * 180) / Math.PI) }
                      : {}),
                    ...(c.scaleX ? { scaleX: c.scaleX } : {}),
                  }
                : null,
            ),
        };
      }),
    };

    expect(verticalSummary.pageCount).toBe(1);
    expect(verticalSummary).toMatchSnapshot();
  });
});
