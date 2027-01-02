// SPDX-License-Identifier: Apache-2.0

import { formatStyleFontForScript } from '../fonts/registry.js';
import type { GridLinesCommand, LineSegment, TextRunCommand } from '../ir/render.js';
import type { FontMeasurer, FontSpec } from '../measurer/types.js';
import type {
  AspectRatioLayoutSpec,
  FontMetadata,
  ForegroundImageSpec,
  GridBodyLayout,
  PaginationStrategy,
  Rect,
  TextRenderStyle,
} from '../schema/template.js';
import {
  type TextParagraph,
  type TextScript,
  type TextToken,
  tokenizeText,
} from '../tokenizer/segmenter.js';
import { matchesForegroundPageScope, normalizeImageMargin } from './obstacles.js';

const LATIN_CLOSE_PUNCT = new Set([',', '.', '!', '?', ';', ':', ')', ']', '}', '%', '"', "'"]);

export interface GridPageGeometry {
  readonly pageIndex: number;
  readonly rows: number;
  readonly cols: number;
  readonly extraTopRows: number;
  readonly originX: number;
  readonly originY: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
  readonly rowGap: number;
  readonly bodyRect: Rect;
}

export interface GridPlacedItem {
  readonly text: string;
  readonly script: TextScript;
  readonly row: number;
  readonly colStart: number;
  /** Number of grid cells spanned (0 for hanging punctuation placed outside right border) */
  readonly colSpan: number;
  readonly x: number;
  readonly y: number;
  readonly hanging: boolean;
}

export interface GridBuiltPage {
  readonly pageIndex: number;
  readonly geometry: GridPageGeometry;
  readonly cutoutMask: readonly (readonly boolean[])[];
  readonly hiddenRightDivider: readonly (readonly boolean[])[];
  readonly items: readonly GridPlacedItem[];
}

export interface GridLayoutOptions {
  readonly aspectLayout: AspectRatioLayoutSpec;
  readonly gridCfg: GridBodyLayout;
  readonly bodyStyle: TextRenderStyle;
  readonly strategy: PaginationStrategy;
  readonly measurer: FontMeasurer;
  readonly customFonts?: Readonly<Record<string, FontMetadata>>;
}

interface WritableRun {
  readonly startCol: number;
  readonly length: number;
}

interface MutableGridPage {
  readonly pageIndex: number;
  readonly geometry: GridPageGeometry;
  readonly cutoutMask: boolean[][];
  readonly hiddenRightDivider: boolean[][];
  readonly items: GridPlacedItem[];
}

interface LastPlacedRowRef {
  readonly pageIndex: number;
  readonly row: number;
  readonly colEnd: number;
  hangCount: number;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Computes exact manuscript grid geometry for a given page.
 * Continuation pages (pageIndex > 0) reclaim vertical space above bodyBounds in exact multiples
 * of (cellHeight + rowGap), keeping bottom margin and bottom-anchored cutouts pixel-aligned.
 */
export function resolveGridPageGeometry(
  aspectLayout: AspectRatioLayoutSpec,
  gridCfg: GridBodyLayout,
  pageIndex: number,
): GridPageGeometry {
  const rowStep = gridCfg.cellHeight + gridCfg.rowGap;
  const cols =
    aspectLayout.gridDimensions?.cols ??
    gridCfg.cols ??
    Math.max(1, Math.floor(aspectLayout.bodyBounds.width / gridCfg.cellWidth));
  const baseRows =
    aspectLayout.gridDimensions?.rows ??
    gridCfg.rows ??
    Math.max(1, Math.floor((aspectLayout.bodyBounds.height + gridCfg.rowGap) / rowStep));

  let extraTopRows = 0;
  if (pageIndex > 0 && aspectLayout.title) {
    const topY = Math.min(aspectLayout.bodyBounds.y, aspectLayout.title.bounds.y);
    extraTopRows = Math.max(0, Math.floor((aspectLayout.bodyBounds.y - topY) / rowStep));
  }

  const rows = baseRows + extraTopRows;
  const originY = aspectLayout.bodyBounds.y - extraTopRows * rowStep;
  const gridWidth = cols * gridCfg.cellWidth;
  const originX =
    aspectLayout.bodyBounds.x + Math.max(0, (aspectLayout.bodyBounds.width - gridWidth) / 2);
  const gridHeight = rows * gridCfg.cellHeight + Math.max(0, rows - 1) * gridCfg.rowGap;

  return {
    pageIndex,
    rows,
    cols,
    extraTopRows,
    originX: round3(originX),
    originY: round3(originY),
    cellWidth: gridCfg.cellWidth,
    cellHeight: gridCfg.cellHeight,
    rowGap: gridCfg.rowGap,
    bodyRect: {
      x: round3(originX),
      y: round3(originY),
      width: round3(gridWidth),
      height: round3(gridHeight),
    },
  };
}

/**
 * Computes how many consecutive grid cells a Latin word needs (ceil(w / cellWidth) with small
 * optical side padding so glyphs never touch grid vertical dividers).
 */
export function computeEnglishCellSpan(
  word: string,
  latinFont: FontSpec,
  cellWidth: number,
  measurer: FontMeasurer,
): { readonly span: number; readonly width: number } {
  const width = measurer.measure(word, latinFont).width;
  const sidePad = Math.min(4, cellWidth * 0.14);
  const span = Math.max(1, Math.ceil((width + sidePad) / cellWidth));
  return { span, width };
}

function buildCutoutMask(
  geometry: GridPageGeometry,
  activeImages: readonly ForegroundImageSpec[],
): boolean[][] {
  const mask: boolean[][] = Array.from({ length: geometry.rows }, () =>
    Array.from({ length: geometry.cols }, () => false),
  );
  const rowStep = geometry.cellHeight + geometry.rowGap;

  for (const img of activeImages) {
    if (img.interaction === 'overlay') continue;

    if (img.gridCutout) {
      const rStart = Math.max(0, img.gridCutout.row + geometry.extraTopRows);
      const rEnd = Math.min(geometry.rows, rStart + img.gridCutout.rowSpan);
      const cStart = Math.max(0, img.gridCutout.col);
      const cEnd = Math.min(geometry.cols, cStart + img.gridCutout.colSpan);
      for (let r = rStart; r < rEnd; r += 1) {
        const rowArr = mask[r];
        if (!rowArr) continue;
        for (let c = cStart; c < cEnd; c += 1) {
          rowArr[c] = true;
        }
      }
      continue;
    }

    // Fallback when a grid-mode skip image omits explicit gridCutout: snap its rect to integer cells
    if (img.interaction === 'skip') {
      const m = normalizeImageMargin(img.margin);
      const imgLeft = img.renderRect.x - m.left;
      const imgRight = img.renderRect.x + img.renderRect.width + m.right;
      const imgTop = img.renderRect.y - m.top;
      const imgBottom = img.renderRect.y + img.renderRect.height + m.bottom;

      for (let r = 0; r < geometry.rows; r += 1) {
        const cellTop = geometry.originY + r * rowStep;
        const cellBottom = cellTop + geometry.cellHeight;
        if (cellBottom <= imgTop || cellTop >= imgBottom) continue;
        const rowArr = mask[r];
        if (!rowArr) continue;
        for (let c = 0; c < geometry.cols; c += 1) {
          const cellLeft = geometry.originX + c * geometry.cellWidth;
          const cellRight = cellLeft + geometry.cellWidth;
          if (cellRight <= imgLeft || cellLeft >= imgRight) continue;
          rowArr[c] = true;
        }
      }
    }
  }

  return mask;
}

function findNextWritableRun(
  mask: readonly (readonly boolean[])[],
  row: number,
  fromCol: number,
  cols: number,
): WritableRun | null {
  const rowMask = mask[row];
  if (!rowMask) return null;

  let c = Math.max(0, fromCol);
  while (c < cols && rowMask[c]) {
    c += 1;
  }
  if (c >= cols) return null;

  const startCol = c;
  while (c < cols && !rowMask[c]) {
    c += 1;
  }
  return { startCol, length: c - startCol };
}

function computeMaxWritableRunOnPage(
  mask: readonly (readonly boolean[])[],
  rows: number,
  cols: number,
): number {
  let maxLen = 1;
  for (let r = 0; r < rows; r += 1) {
    let cur = 0;
    const rowMask = mask[r];
    if (!rowMask) continue;
    for (let c = 0; c < cols; c += 1) {
      if (!rowMask[c]) {
        cur += 1;
        if (cur > maxLen) maxLen = cur;
      } else {
        cur = 0;
      }
    }
  }
  return maxLen;
}

function isLineStartProhibited(token: TextToken): boolean {
  if (token.kind === 'cjk-punct-close') return true;
  if (token.kind === 'latin-punct' && LATIN_CLOSE_PUNCT.has(token.text)) return true;
  return false;
}

function splitWordToFitSpan(
  word: string,
  maxCols: number,
  latinFont: FontSpec,
  cellWidth: number,
  measurer: FontMeasurer,
): { readonly head: string; readonly tail: string; readonly span: number; readonly width: number } {
  const chars = Array.from(word);
  let bestCount = 1;
  let bestMetrics = computeEnglishCellSpan(chars[0] as string, latinFont, cellWidth, measurer);

  for (let i = 2; i <= chars.length; i += 1) {
    const candidate = chars.slice(0, i).join('');
    const metrics = computeEnglishCellSpan(candidate, latinFont, cellWidth, measurer);
    if (metrics.span <= maxCols) {
      bestCount = i;
      bestMetrics = metrics;
    } else {
      break;
    }
  }

  return {
    head: chars.slice(0, bestCount).join(''),
    tail: chars.slice(bestCount).join(''),
    span: Math.min(bestMetrics.span, maxCols),
    width: bestMetrics.width,
  };
}

function getBaselineY(
  geometry: GridPageGeometry,
  row: number,
  fontSize: number,
  baselineOffsetPx: number,
): number {
  const rowStep = geometry.cellHeight + geometry.rowGap;
  const rowTop = geometry.originY + row * rowStep;
  const topLeading = Math.max(0, (geometry.cellHeight - fontSize) / 2);
  return round3(rowTop + topLeading + fontSize * 0.82 + baselineOffsetPx);
}

interface GridPassResult {
  readonly pages: MutableGridPage[];
}

function runGridPass(
  paragraphs: readonly TextParagraph[],
  options: GridLayoutOptions,
  forcedLastPageIndex?: number,
): GridPassResult {
  const { aspectLayout, gridCfg, bodyStyle, strategy, measurer, customFonts } = options;

  const cjkMeta = formatStyleFontForScript(bodyStyle, 'cjk', customFonts);
  const latinMeta = formatStyleFontForScript(bodyStyle, 'latin', customFonts);
  const cjkFont: FontSpec = {
    family: cjkMeta.family,
    size: bodyStyle.fontSize,
    weight: bodyStyle.fontWeight,
    style: bodyStyle.fontStyle,
  };
  const latinFont: FontSpec = {
    family: latinMeta.family,
    size: bodyStyle.fontSize,
    weight: bodyStyle.fontWeight,
    style: bodyStyle.fontStyle,
  };

  const getActiveCutoutImages = (pageIndex: number): ForegroundImageSpec[] => {
    const totalForCheck = forcedLastPageIndex !== undefined ? forcedLastPageIndex + 1 : undefined;
    return aspectLayout.foregroundImages.filter((img) => {
      if (img.interaction === 'overlay') return false;
      if (img.pageScope === 'last') {
        return forcedLastPageIndex !== undefined && pageIndex === forcedLastPageIndex;
      }
      return matchesForegroundPageScope(img.pageScope, pageIndex, totalForCheck);
    });
  };

  const createPage = (pageIndex: number): MutableGridPage => {
    const geometry = resolveGridPageGeometry(aspectLayout, gridCfg, pageIndex);
    const activeImages = getActiveCutoutImages(pageIndex);
    const cutoutMask = buildCutoutMask(geometry, activeImages);
    const hiddenRightDivider = Array.from({ length: geometry.rows }, () =>
      Array.from({ length: geometry.cols }, () => false),
    );
    return {
      pageIndex,
      geometry,
      cutoutMask,
      hiddenRightDivider,
      items: [],
    };
  };

  const pages: MutableGridPage[] = [createPage(0)];
  let pageIdx = 0;
  let row = 0;
  let col = 0;

  const currentPage = (): MutableGridPage => pages[pageIdx] as MutableGridPage;

  const startNewPage = (): void => {
    pageIdx += 1;
    pages.push(createPage(pageIdx));
    row = 0;
    col = 0;
  };

  const advanceToNextRow = (): void => {
    row += 1;
    col = 0;
    while (true) {
      const page = currentPage();
      if (row >= page.geometry.rows) {
        startNewPage();
        continue;
      }
      if (findNextWritableRun(page.cutoutMask, row, 0, page.geometry.cols) !== null) {
        return;
      }
      row += 1;
    }
  };

  const ensureValidCursor = (): WritableRun => {
    while (true) {
      const page = currentPage();
      if (row >= page.geometry.rows) {
        startNewPage();
        continue;
      }
      const run = findNextWritableRun(page.cutoutMask, row, col, page.geometry.cols);
      if (run) {
        col = run.startCol;
        return run;
      }
      row += 1;
      col = 0;
    }
  };

  const markSpanDividersHidden = (
    page: MutableGridPage,
    r: number,
    cStart: number,
    span: number,
  ): void => {
    const dividerRow = page.hiddenRightDivider[r];
    if (!dividerRow) return;
    for (let k = 0; k < span - 1; k += 1) {
      const idx = cStart + k;
      if (idx >= 0 && idx < page.geometry.cols - 1) {
        dividerRow[idx] = true;
      }
    }
  };

  const placeSingleParagraph = (para: TextParagraph, isFirstOnDoc: boolean, prevStanza: number) => {
    const tokens = tokenizeText(para.text).filter((t) => t.kind !== 'newline');
    if (tokens.length === 0) return;

    const indentCells = Math.max(0, gridCfg.firstLineIndentCells ?? 0);

    // Move to fresh row for each new paragraph (with optional blank row when unindented stanza changes)
    if (!isFirstOnDoc) {
      advanceToNextRow();
      if (indentCells === 0 && para.stanzaIndex !== prevStanza && currentPage().items.length > 0) {
        if (row + 1 < currentPage().geometry.rows) {
          row += 1;
          col = 0;
        } else {
          startNewPage();
        }
      }
    }

    // Apply paragraph first-line indent (e.g., 2 cells for Chinese manuscript 空两格)
    if (indentCells > 0) {
      const run = ensureValidCursor();
      if (indentCells < run.length) {
        col = run.startCol + indentCells;
      } else {
        col = Math.min(currentPage().geometry.cols, run.startCol + indentCells);
      }
    }

    let placedInCurrentRow = 0;
    const rowState: { prevRowRef: LastPlacedRowRef | null } = { prevRowRef: null };
    let currentRowLastCol = -1;
    let currentRowPageIdx = pageIdx;
    let currentRowNum = row;

    const recordPlacement = (targetPageIdx: number, targetRow: number, colEnd: number): void => {
      if (targetPageIdx !== currentRowPageIdx || targetRow !== currentRowNum) {
        if (currentRowLastCol >= 0) {
          rowState.prevRowRef = {
            pageIndex: currentRowPageIdx,
            row: currentRowNum,
            colEnd: currentRowLastCol,
            hangCount: 0,
          };
        }
        currentRowPageIdx = targetPageIdx;
        currentRowNum = targetRow;
        placedInCurrentRow = 0;
      }
      placedInCurrentRow += 1;
      currentRowLastCol = colEnd;
    };

    const wrapRowWithinParagraph = (): void => {
      if (currentRowLastCol >= 0) {
        rowState.prevRowRef = {
          pageIndex: currentRowPageIdx,
          row: currentRowNum,
          colEnd: currentRowLastCol,
          hangCount: 0,
        };
      }
      advanceToNextRow();
      currentRowPageIdx = pageIdx;
      currentRowNum = row;
      currentRowLastCol = -1;
      placedInCurrentRow = 0;
    };

    for (let ti = 0; ti < tokens.length; ti += 1) {
      const token = tokens[ti] as TextToken;

      // Skip inter-word whitespace inside manuscript grid (cross-cell boxes already carry optical padding)
      if (token.kind === 'whitespace') {
        continue;
      }

      // Check ADR-005 hanging punctuation when starting a wrapped continuation row
      const prevRef = rowState.prevRowRef;
      if (
        gridCfg.punctuationHanging &&
        placedInCurrentRow === 0 &&
        prevRef !== null &&
        prevRef.hangCount < 2 &&
        isLineStartProhibited(token)
      ) {
        const prevPage = pages[prevRef.pageIndex] as MutableGridPage;
        const nextColAfterPrev = prevRef.colEnd + 1;
        const prevRowMask = prevPage.cutoutMask[prevRef.row];
        const blockedByCutout =
          nextColAfterPrev < prevPage.geometry.cols && Boolean(prevRowMask?.[nextColAfterPrev]);

        if (!blockedByCutout) {
          const isLatin = token.script === 'latin';
          const hangOffset = prevRef.hangCount * (bodyStyle.fontSize * 0.55);
          const hangX = round3(
            prevPage.geometry.originX +
              nextColAfterPrev * prevPage.geometry.cellWidth +
              1 +
              hangOffset,
          );
          const hangY = getBaselineY(
            prevPage.geometry,
            prevRef.row,
            bodyStyle.fontSize,
            isLatin ? latinMeta.baselineOffsetPx : cjkMeta.baselineOffsetPx,
          );
          prevPage.items.push({
            text: token.text,
            script: token.script,
            row: prevRef.row,
            colStart: nextColAfterPrev,
            colSpan: 0,
            x: hangX,
            y: hangY,
            hanging: true,
          });
          prevRef.hangCount += 1;
          continue;
        }
      }

      // Indivisible 2-cell CJK marks (——, ……, ──)
      if (token.kind === 'cjk-punct-connect') {
        let run = ensureValidCursor();
        if (run.length < 2 && currentPage().geometry.cols >= 2) {
          wrapRowWithinParagraph();
          run = ensureValidCursor();
        }
        const page = currentPage();
        const span = Math.min(2, run.length);
        const w = measurer.measure(token.text, cjkFont).width;
        const boxW = span * page.geometry.cellWidth;
        const x = round3(
          page.geometry.originX +
            run.startCol * page.geometry.cellWidth +
            Math.max(0, (boxW - w) / 2),
        );
        const y = getBaselineY(page.geometry, row, bodyStyle.fontSize, cjkMeta.baselineOffsetPx);

        page.items.push({
          text: token.text,
          script: 'cjk',
          row,
          colStart: run.startCol,
          colSpan: span,
          x,
          y,
          hanging: false,
        });
        if (gridCfg.hideInnerLinesForEnglish && span > 1) {
          markSpanDividersHidden(page, row, run.startCol, span);
        }
        recordPlacement(pageIdx, row, run.startCol + span - 1);
        col = run.startCol + span;
        if (col >= page.geometry.cols) {
          // Only wrap eagerly if more tokens follow
          if (ti + 1 < tokens.length) {
            wrapRowWithinParagraph();
          }
        }
        continue;
      }

      // ADR-005 English continuous cross-cell word placement
      if (token.kind === 'latin-word' && gridCfg.englishCrossCell) {
        let remaining = token.text;
        while (remaining.length > 0) {
          let run = ensureValidCursor();
          const page = currentPage();
          const metrics = computeEnglishCellSpan(
            remaining,
            latinFont,
            page.geometry.cellWidth,
            measurer,
          );

          if (metrics.span <= run.length) {
            const boxW = metrics.span * page.geometry.cellWidth;
            const x = round3(
              page.geometry.originX +
                run.startCol * page.geometry.cellWidth +
                Math.max(1, (boxW - metrics.width) / 2),
            );
            const y = getBaselineY(
              page.geometry,
              row,
              bodyStyle.fontSize,
              latinMeta.baselineOffsetPx,
            );

            page.items.push({
              text: remaining,
              script: 'latin',
              row,
              colStart: run.startCol,
              colSpan: metrics.span,
              x,
              y,
              hanging: false,
            });
            if (gridCfg.hideInnerLinesForEnglish && metrics.span > 1) {
              markSpanDividersHidden(page, row, run.startCol, metrics.span);
            }
            recordPlacement(pageIdx, row, run.startCol + metrics.span - 1);
            col = run.startCol + metrics.span;
            remaining = '';
            if (col >= page.geometry.cols && ti + 1 < tokens.length) {
              wrapRowWithinParagraph();
            }
            break;
          }

          // Does this word fit cleanly on a full fresh row?
          const maxRowCols = computeMaxWritableRunOnPage(
            page.cutoutMask,
            page.geometry.rows,
            page.geometry.cols,
          );
          if (metrics.span <= maxRowCols) {
            // Try advancing past a cutout on the same row or moving to the next row
            const nextRunSameRow = findNextWritableRun(
              page.cutoutMask,
              row,
              run.startCol + run.length,
              page.geometry.cols,
            );
            if (nextRunSameRow && metrics.span <= nextRunSameRow.length) {
              col = nextRunSameRow.startCol;
              continue;
            }
            wrapRowWithinParagraph();
            continue;
          }

          // Ultra-long English word exceeding a single row's width: break cleanly into row-fitting chunks
          if (run.length < Math.min(4, maxRowCols) && placedInCurrentRow > 0) {
            wrapRowWithinParagraph();
            run = ensureValidCursor();
          }
          const activePage = currentPage();
          const chunk = splitWordToFitSpan(
            remaining,
            run.length,
            latinFont,
            activePage.geometry.cellWidth,
            measurer,
          );
          const boxW = chunk.span * activePage.geometry.cellWidth;
          const x = round3(
            activePage.geometry.originX +
              run.startCol * activePage.geometry.cellWidth +
              Math.max(1, (boxW - chunk.width) / 2),
          );
          const y = getBaselineY(
            activePage.geometry,
            row,
            bodyStyle.fontSize,
            latinMeta.baselineOffsetPx,
          );

          activePage.items.push({
            text: chunk.head,
            script: 'latin',
            row,
            colStart: run.startCol,
            colSpan: chunk.span,
            x,
            y,
            hanging: false,
          });
          if (gridCfg.hideInnerLinesForEnglish && chunk.span > 1) {
            markSpanDividersHidden(activePage, row, run.startCol, chunk.span);
          }
          recordPlacement(pageIdx, row, run.startCol + chunk.span - 1);
          col = run.startCol + chunk.span;
          remaining = chunk.tail;
          if (remaining.length > 0 || (col >= activePage.geometry.cols && ti + 1 < tokens.length)) {
            wrapRowWithinParagraph();
          }
        }
        continue;
      }

      // Single-cell placement (CJK char, CJK punct, Latin punct, or non-cross-cell Latin chars)
      const charsToPlace =
        token.kind === 'latin-word' && !gridCfg.englishCrossCell
          ? Array.from(token.text)
          : [token.text];

      for (let ci = 0; ci < charsToPlace.length; ci += 1) {
        const ch = charsToPlace[ci] as string;
        let run = ensureValidCursor();

        // Avoid stranding an opening punctuation alone at the very last cell of a row
        if (
          gridCfg.punctuationHanging &&
          token.kind === 'cjk-punct-open' &&
          run.length === 1 &&
          ti + 1 < tokens.length &&
          currentPage().geometry.cols > 1
        ) {
          wrapRowWithinParagraph();
          run = ensureValidCursor();
        }

        const page = currentPage();
        const isLatin = token.script === 'latin';
        const fontSpec = isLatin ? latinFont : cjkFont;
        const w = measurer.measure(ch, fontSpec).width;
        const x = round3(
          page.geometry.originX +
            run.startCol * page.geometry.cellWidth +
            Math.max(0, (page.geometry.cellWidth - w) / 2),
        );
        const y = getBaselineY(
          page.geometry,
          row,
          bodyStyle.fontSize,
          isLatin ? latinMeta.baselineOffsetPx : cjkMeta.baselineOffsetPx,
        );

        page.items.push({
          text: ch,
          script: token.script,
          row,
          colStart: run.startCol,
          colSpan: 1,
          x,
          y,
          hanging: false,
        });
        recordPlacement(pageIdx, row, run.startCol);
        col = run.startCol + 1;
        const hasMore = ci + 1 < charsToPlace.length || ti + 1 < tokens.length;
        if (col >= page.geometry.cols && hasMore) {
          wrapRowWithinParagraph();
        }
      }
    }
  };

  // Estimate rows needed for a group of paragraphs on a fresh grid for paragraph/stanza pagination
  const estimateRowsOnFreshGrid = (group: readonly TextParagraph[]): number => {
    const probe = runGridPass(group, { ...options, strategy: 'greedy' }, undefined);
    if (probe.pages.length > 1) return Number.POSITIVE_INFINITY;
    const p0 = probe.pages[0];
    if (!p0 || p0.items.length === 0) return 0;
    let maxRow = 0;
    for (const it of p0.items) {
      if (it.row > maxRow) maxRow = it.row;
    }
    return maxRow + 1;
  };

  const countRemainingWritableRows = (): number => {
    const page = currentPage();
    let count = 0;
    const startRow = page.items.length === 0 ? row : row + 1;
    for (let r = startRow; r < page.geometry.rows; r += 1) {
      if (findNextWritableRun(page.cutoutMask, r, 0, page.geometry.cols) !== null) {
        count += 1;
      }
    }
    return count;
  };

  let lastStanza = -1;
  let placedAny = false;

  if (strategy === 'greedy') {
    for (const para of paragraphs) {
      placeSingleParagraph(para, !placedAny, lastStanza);
      placedAny = true;
      lastStanza = para.stanzaIndex;
    }
    return { pages };
  }

  if (strategy === 'paragraph') {
    for (const para of paragraphs) {
      if (placedAny && currentPage().items.length > 0) {
        const needed = estimateRowsOnFreshGrid([para]);
        const remaining = countRemainingWritableRows();
        if (needed <= currentPage().geometry.rows && needed > remaining) {
          startNewPage();
          placedAny = false;
        }
      }
      placeSingleParagraph(para, !placedAny, lastStanza);
      placedAny = true;
      lastStanza = para.stanzaIndex;
    }
    return { pages };
  }

  // stanza pagination
  let i = 0;
  while (i < paragraphs.length) {
    const stanzaId = (paragraphs[i] as TextParagraph).stanzaIndex;
    const group: TextParagraph[] = [];
    while (i < paragraphs.length && (paragraphs[i] as TextParagraph).stanzaIndex === stanzaId) {
      group.push(paragraphs[i] as TextParagraph);
      i += 1;
    }
    if (placedAny && currentPage().items.length > 0) {
      const needed = estimateRowsOnFreshGrid(group);
      const remaining = countRemainingWritableRows();
      if (needed <= currentPage().geometry.rows && needed > remaining) {
        startNewPage();
        placedAny = false;
      }
    }
    for (const para of group) {
      placeSingleParagraph(para, !placedAny, lastStanza);
      placedAny = true;
      lastStanza = para.stanzaIndex;
    }
  }

  return { pages };
}

/**
 * Paginates paragraphs into Chinese manuscript grid pages, cleanly resolving `pageScope: 'last'`
 * integer grid cutouts (such as bottom-right seal stamps) so text never overlaps the stamp.
 */
export function layoutGridPages(
  paragraphs: readonly TextParagraph[],
  options: GridLayoutOptions,
): GridBuiltPage[] {
  const hasLastCutout = options.aspectLayout.foregroundImages.some(
    (img) => img.interaction !== 'overlay' && img.pageScope === 'last',
  );

  const pass1 = runGridPass(paragraphs, options, undefined);
  if (!hasLastCutout) {
    return pass1.pages;
  }

  const candidateLastIdx = pass1.pages.length - 1;
  const pass2 = runGridPass(paragraphs, options, candidateLastIdx);
  if (pass2.pages.length === pass1.pages.length) {
    return pass2.pages;
  }

  // Cutout on candidateLastIdx pushed overflow text to a new final page; place cutout on that new final page
  const pass3 = runGridPass(paragraphs, options, pass2.pages.length - 1);
  return pass3.pages;
}

/**
 * Emits crisp manuscript grid line segments for a page:
 * - Double-line row borders (top & bottom per row separated by rowGap)
 * - Automatic cutout omission around integer gridCutout blocks
 * - Automatic interior vertical divider omission for cross-cell English words and 2-cell marks
 */
export function buildGridLinesCommand(
  page: GridBuiltPage,
  gridCfg: GridBodyLayout,
): GridLinesCommand {
  const { geometry, cutoutMask, hiddenRightDivider } = page;
  const { rows, cols, originX, originY, cellWidth, cellHeight, rowGap } = geometry;
  const rowStep = cellHeight + rowGap;
  const segments: LineSegment[] = [];

  for (let r = 0; r < rows; r += 1) {
    const rowMask = cutoutMask[r];
    const hiddenRow = hiddenRightDivider[r];
    if (!rowMask || !hiddenRow) continue;

    const rowTop = round3(originY + r * rowStep);
    const rowBottom = round3(rowTop + cellHeight);

    // Horizontal top & bottom borders (merged across contiguous non-cutout columns)
    let c = 0;
    while (c < cols) {
      if (rowMask[c]) {
        c += 1;
        continue;
      }
      const startCol = c;
      while (c < cols && !rowMask[c]) {
        c += 1;
      }
      const x1 = round3(originX + startCol * cellWidth);
      const x2 = round3(originX + c * cellWidth);
      segments.push({ x1, y1: rowTop, x2, y2: rowTop });
      segments.push({ x1, y1: rowBottom, x2, y2: rowBottom });
    }

    // Vertical column borders (skip cutout interiors & hidden cross-cell interior dividers)
    for (let b = 0; b <= cols; b += 1) {
      const leftActive = b > 0 && !rowMask[b - 1];
      const rightActive = b < cols && !rowMask[b];
      if (!leftActive && !rightActive) continue;
      if (leftActive && rightActive && hiddenRow[b - 1]) continue;

      const x = round3(originX + b * cellWidth);
      segments.push({ x1: x, y1: rowTop, x2: x, y2: rowBottom });
    }
  }

  return {
    type: 'grid-lines',
    color: gridCfg.gridBorder.color,
    width: gridCfg.gridBorder.width,
    segments,
  };
}

/**
 * Converts placed manuscript grid items on a page into standard TextRunCommand[].
 */
export function buildGridTextCommands(
  page: GridBuiltPage,
  bodyStyle: TextRenderStyle,
  customFonts?: Readonly<Record<string, FontMetadata>>,
): TextRunCommand[] {
  const cjkMeta = formatStyleFontForScript(bodyStyle, 'cjk', customFonts);
  const latinMeta = formatStyleFontForScript(bodyStyle, 'latin', customFonts);

  return page.items.map((item) => {
    const meta = item.script === 'latin' ? latinMeta : cjkMeta;
    return {
      type: 'text-run',
      text: item.text,
      x: item.x,
      y: item.y,
      fontFamily: meta.family,
      fontSize: bodyStyle.fontSize,
      fontWeight: bodyStyle.fontWeight,
      fontStyle: bodyStyle.fontStyle,
      fill: bodyStyle.fill,
      ...(bodyStyle.stroke ? { stroke: bodyStyle.stroke } : {}),
      role: 'body',
    };
  });
}
