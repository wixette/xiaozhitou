// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  layoutDocument,
  MockFontMeasurer,
  SAMPLE_EDITORIAL_HORIZONTAL,
  SAMPLE_NOTEBOOK_RULED,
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
});
