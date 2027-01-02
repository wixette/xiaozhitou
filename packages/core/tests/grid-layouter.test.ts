// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  buildGridLinesCommand,
  computeEnglishCellSpan,
  type GridBodyLayout,
  type GridLinesCommand,
  layoutDocument,
  layoutGridPages,
  MockFontMeasurer,
  renderPageToCanvas,
  resolveGridPageGeometry,
  SAMPLE_MANUSCRIPT_GRID,
  splitIntoParagraphs,
  type TemplateSchema,
} from '../src/index.js';

function getGridConfig(tpl: TemplateSchema): GridBodyLayout {
  if (tpl.bodyLayout.mode !== 'grid') {
    throw new Error('Expected grid template');
  }
  return tpl.bodyLayout;
}

describe('GridLayouter (v0.0.4 Chinese Manuscript Paper Mode)', () => {
  it('computes page 0 and continuation page geometry with bottom-aligned extra top rows', () => {
    const gridCfg = getGridConfig(SAMPLE_MANUSCRIPT_GRID);
    const l34 = SAMPLE_MANUSCRIPT_GRID.layouts['3:4'];
    const l916 = SAMPLE_MANUSCRIPT_GRID.layouts['9:16'];
    if (!l34 || !l916) throw new Error('Expected 3:4 and 9:16 layouts');

    const p0_34 = resolveGridPageGeometry(l34, gridCfg, 0);
    const p1_34 = resolveGridPageGeometry(l34, gridCfg, 1);
    expect(p0_34.rows).toBe(13);
    expect(p0_34.cols).toBe(15);
    expect(p0_34.extraTopRows).toBe(0);
    expect(p1_34.rows).toBe(14);
    expect(p1_34.extraTopRows).toBe(1);
    // Exact bottom alignment across pages
    expect(p0_34.originY + p0_34.bodyRect.height).toBe(p1_34.originY + p1_34.bodyRect.height);

    const p0_916 = resolveGridPageGeometry(l916, gridCfg, 0);
    const p1_916 = resolveGridPageGeometry(l916, gridCfg, 1);
    expect(p0_916.rows).toBe(18);
    expect(p1_916.rows).toBe(20);
    expect(p1_916.extraTopRows).toBe(2);
    expect(p0_916.originY + p0_916.bodyRect.height).toBe(p1_916.originY + p1_916.bodyRect.height);
  });

  it('lays out English words continuously across cells, wraps whole words, and hides inner dividers', () => {
    const measurer = new MockFontMeasurer();
    const gridCfg: GridBodyLayout = {
      ...getGridConfig(SAMPLE_MANUSCRIPT_GRID),
      firstLineIndentCells: 0,
      hideInnerLinesForEnglish: true,
    };
    const l34 = SAMPLE_MANUSCRIPT_GRID.layouts['3:4'];
    if (!l34) throw new Error('Expected 3:4 layout');

    const spanCalc = computeEnglishCellSpan(
      'TypeScript',
      { family: 'Inter', size: 22, weight: 400, style: 'normal' },
      30,
      measurer,
    );
    expect(spanCalc.span).toBeGreaterThanOrEqual(4);
    expect(spanCalc.span).toBeLessThanOrEqual(6);

    // Fill 12 CJK cells on a 15-col row, then place "TypeScript" (needs >= 4 cells -> wraps whole word to row 1)
    const body = '中文稿纸排布英文专有名词 TypeScript 和 AI 工具。';
    const pages = layoutGridPages(splitIntoParagraphs(body), {
      aspectLayout: { ...l34, foregroundImages: [] },
      gridCfg,
      bodyStyle: SAMPLE_MANUSCRIPT_GRID.bodyStyle,
      strategy: 'greedy',
      measurer,
    });

    expect(pages.length).toBe(1);
    const page0 = pages[0];
    if (!page0) throw new Error('Expected page 0');

    const tsItem = page0.items.find((it) => it.text === 'TypeScript');
    expect(tsItem).toBeDefined();
    expect(tsItem?.row).toBe(1);
    expect(tsItem?.colStart).toBe(0);
    expect(tsItem?.colSpan).toBe(spanCalc.span);
    expect(tsItem?.script).toBe('latin');

    // Interior vertical dividers inside TypeScript's span must be hidden
    for (let k = 0; k < spanCalc.span - 1; k += 1) {
      expect(page0.hiddenRightDivider[1]?.[k]).toBe(true);
    }

    // Verify buildGridLinesCommand actually omits those interior vertical segments
    const gridLines = buildGridLinesCommand(page0, gridCfg);
    const row1Top = page0.geometry.originY + (gridCfg.cellHeight + gridCfg.rowGap);
    const row1VerticalXs = gridLines.segments
      .filter((s) => s.x1 === s.x2 && Math.abs(s.y1 - row1Top) < 0.01)
      .map((s) => s.x1);

    const hiddenX = page0.geometry.originX + gridCfg.cellWidth; // boundary between col 0 and col 1
    expect(row1VerticalXs).not.toContain(hiddenX);
    // Outer left edge of TypeScript & right edge after span must still be drawn
    expect(row1VerticalXs).toContain(page0.geometry.originX);
    expect(row1VerticalXs).toContain(page0.geometry.originX + spanCalc.span * gridCfg.cellWidth);

    // When englishCrossCell is false, Latin words fall back to 1 char per cell
    const charByCharPages = layoutGridPages(splitIntoParagraphs('Hello'), {
      aspectLayout: { ...l34, foregroundImages: [] },
      gridCfg: { ...gridCfg, englishCrossCell: false },
      bodyStyle: SAMPLE_MANUSCRIPT_GRID.bodyStyle,
      strategy: 'greedy',
      measurer,
    });
    expect(charByCharPages[0]?.items.map((i) => i.text)).toEqual(['H', 'e', 'l', 'l', 'o']);
    expect(charByCharPages[0]?.items.every((i) => i.colSpan === 1)).toBe(true);
  });

  it('splits ultra-long English words exceeding total grid width cleanly across rows without overflow', () => {
    const measurer = new MockFontMeasurer();
    const gridCfg: GridBodyLayout = {
      ...getGridConfig(SAMPLE_MANUSCRIPT_GRID),
      firstLineIndentCells: 0,
    };
    const l34 = SAMPLE_MANUSCRIPT_GRID.layouts['3:4'];
    if (!l34) throw new Error('Expected 3:4 layout');

    const ultraLong =
      'SupercalifragilisticexpialidociousPneumonoultramicroscopicsilicovolcanoconiosis';
    const pages = layoutGridPages(splitIntoParagraphs(`前缀 ${ultraLong} 后缀`), {
      aspectLayout: { ...l34, foregroundImages: [] },
      gridCfg,
      bodyStyle: SAMPLE_MANUSCRIPT_GRID.bodyStyle,
      strategy: 'greedy',
      measurer,
    });

    const allItems = pages.flatMap((p) => p.items);
    const latinChunks = allItems.filter((it) => it.script === 'latin');
    expect(latinChunks.length).toBeGreaterThanOrEqual(2);
    expect(latinChunks.map((c) => c.text).join('')).toBe(ultraLong);

    // No chunk may overflow grid column bounds
    for (const chunk of latinChunks) {
      expect(chunk.colStart + chunk.colSpan).toBeLessThanOrEqual(15);
    }
  });

  it('hangs line-start prohibited punctuation at right margin and keeps opening/double marks unbroken', () => {
    const measurer = new MockFontMeasurer();
    const gridCfg: GridBodyLayout = {
      ...getGridConfig(SAMPLE_MANUSCRIPT_GRID),
      firstLineIndentCells: 0,
      punctuationHanging: true,
    };
    const l34 = SAMPLE_MANUSCRIPT_GRID.layouts['3:4'];
    if (!l34) throw new Error('Expected 3:4 layout');

    // Exactly 15 CJK chars fill row 0 (cols 0..14), followed by "》，" (2 closing marks -> hang outside row 0 right border)
    const fifteenChars = '一二三四五六七八九十甲乙丙丁戊';
    const body = `${fifteenChars}》，《新行首字——破折号……省略`;
    const pages = layoutGridPages(splitIntoParagraphs(body), {
      aspectLayout: { ...l34, foregroundImages: [] },
      gridCfg,
      bodyStyle: SAMPLE_MANUSCRIPT_GRID.bodyStyle,
      strategy: 'greedy',
      measurer,
    });

    const page0 = pages[0];
    if (!page0) throw new Error('Expected page 0');
    const rightBorderX = page0.geometry.originX + 15 * gridCfg.cellWidth;

    const hungItems = page0.items.filter((it) => it.hanging);
    expect(hungItems.map((it) => it.text)).toEqual(['》', '，']);
    for (const h of hungItems) {
      expect(h.row).toBe(0);
      expect(h.colSpan).toBe(0);
      expect(h.x).toBeGreaterThan(rightBorderX);
    }
    // Second hung mark sits further right than the first
    expect((hungItems[1]?.x ?? 0) > (hungItems[0]?.x ?? 0)).toBe(true);

    // Next token "《" starts cleanly at row 1, col 0
    const openQuote = page0.items.find((it) => it.text === '《');
    expect(openQuote?.row).toBe(1);
    expect(openQuote?.colStart).toBe(0);

    // Indivisible double marks "——" and "……" occupy 2 consecutive cells with hidden inner divider
    const emDash = page0.items.find((it) => it.text === '——');
    const ellipsis = page0.items.find((it) => it.text === '……');
    expect(emDash?.colSpan).toBe(2);
    expect(ellipsis?.colSpan).toBe(2);
    if (emDash) {
      expect(page0.hiddenRightDivider[emDash.row]?.[emDash.colStart]).toBe(true);
    }

    // Opening punctuation at col 14 (last cell of row) advances to row 1 col 0 instead of stranding
    const strandTest = `${'一二三四五六七八九十甲乙丙丁'}《书名》`;
    const strandPages = layoutGridPages(splitIntoParagraphs(strandTest), {
      aspectLayout: { ...l34, foregroundImages: [] },
      gridCfg,
      bodyStyle: SAMPLE_MANUSCRIPT_GRID.bodyStyle,
      strategy: 'greedy',
      measurer,
    });
    const movedOpen = strandPages[0]?.items.find((it) => it.text === '《');
    expect(movedOpen?.row).toBe(1);
    expect(movedOpen?.colStart).toBe(0);
  });

  it('carves integer grid cutouts for last-page seal stamp without text overlap and supports paragraph/stanza pagination', () => {
    const measurer = new MockFontMeasurer();
    // Long multi-paragraph text that fills 2+ pages on 3:4 13x15 manuscript grid
    const longBody = Array.from(
      { length: 7 },
      (_, idx) =>
        `第${idx + 1}段：在传统中文稿纸上书写随笔，汉字与标点严丝合缝落入方格，遇到英文单词如 xiaozhitou 或 Pretext 时则自动跨格连续排布，绝不把单词生硬拆散。`,
    ).join('\n\n');

    const doc = layoutDocument({
      template: SAMPLE_MANUSCRIPT_GRID,
      aspectRatio: '3:4',
      title: '绿格原稿纸 · 稿纸排版验收',
      body: longBody,
      measurer,
    });

    expect(doc.pages.length).toBeGreaterThanOrEqual(2);

    // Every page emits a GridLinesCommand
    for (const p of doc.pages) {
      const gridCmd = p.commands.find((c): c is GridLinesCommand => c.type === 'grid-lines');
      expect(gridCmd).toBeDefined();
      expect(gridCmd?.segments.length).toBeGreaterThan(20);
    }

    // Last-page seal stamp appears ONLY on the final page
    const firstImages = doc.pages[0]?.commands.filter((c) => c.type === 'image') ?? [];
    const lastPage = doc.pages[doc.pages.length - 1];
    const lastImages = lastPage?.commands.filter((c) => c.type === 'image') ?? [];
    expect(firstImages.length).toBe(0);
    expect(lastImages.length).toBe(1);
    expect(lastImages[0]?.type === 'image' && lastImages[0].id).toBe('stamp-bottom-right');

    // No body text on the final page may collide with stamp-bottom-right renderRect {x:405, y:538, w:90, h:90}
    const lastBodyRuns =
      lastPage?.commands.filter((c) => c.type === 'text-run' && c.role === 'body') ?? [];
    for (const run of lastBodyRuns) {
      if (run.type !== 'text-run') continue;
      const inStampX = run.x >= 404 && run.x <= 496;
      const inStampY = run.y >= 518 && run.y <= 630;
      expect(inStampX && inStampY).toBe(false);
    }

    // Footer page number uses natural Chinese current-total format ("第一页，共二页" etc.)
    const p0Footer = doc.pages[0]?.commands
      .filter((c) => c.type === 'text-run' && c.role === 'page-number')
      .map((c) => (c.type === 'text-run' ? c.text : ''))
      .join('');
    expect(p0Footer).toContain('第一页，共');

    // Verify paragraph & stanza pagination strategies produce valid multi-page documents
    const paraDoc = layoutDocument({
      template: SAMPLE_MANUSCRIPT_GRID,
      aspectRatio: '3:4',
      title: '段落分页稿纸',
      body: longBody,
      paginationOverride: 'paragraph',
      measurer,
    });
    expect(paraDoc.pages.length).toBeGreaterThanOrEqual(2);

    const stanzaDoc = layoutDocument({
      template: SAMPLE_MANUSCRIPT_GRID,
      aspectRatio: '3:4',
      title: '按节分页稿纸',
      body: longBody,
      paginationOverride: 'stanza',
      measurer,
    });
    expect(stanzaDoc.pages.length).toBeGreaterThanOrEqual(2);

    // Verify Canvas 2D renderer executes GridLinesCommand with lineCap = 'square' cleanly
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
      save: () => ops.push('save'),
      restore: () => ops.push('restore'),
      beginPath: () => ops.push('beginPath'),
      moveTo: () => ops.push('moveTo'),
      lineTo: () => ops.push('lineTo'),
      stroke: () => ops.push(`stroke:${mockCtx.lineCap}`),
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

    if (doc.pages[0]) {
      renderPageToCanvas(doc.pages[0], mockCanvas, { scale: 2 });
    }
    expect(ops).toContain('stroke:square');
    expect(ops).toContain('fillText');
  });
});
