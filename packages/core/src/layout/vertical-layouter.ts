// SPDX-License-Identifier: Apache-2.0

import { formatStyleFontForScript, resolveFontMetadata } from '../fonts/registry.js';
import type { TextRunCommand } from '../ir/render.js';
import type { FontMeasurer, FontSpec } from '../measurer/types.js';
import type {
  AspectRatioLayoutSpec,
  FontMetadata,
  ForegroundImageSpec,
  PaginationStrategy,
  Rect,
  TextRenderStyle,
  VerticalBodyLayout,
} from '../schema/template.js';
import {
  type TextParagraph,
  type TextScript,
  type TextToken,
  tokenizeText,
} from '../tokenizer/segmenter.js';
import { matchesForegroundPageScope, normalizeImageMargin } from './obstacles.js';
import { resolveVerticalPunctuation } from './vertical-punct.js';

const LATIN_CLOSE_PUNCT = new Set([',', '.', '!', '?', ';', ':', ')', ']', '}', '%']);

export interface VerticalPageGeometry {
  readonly pageIndex: number;
  readonly cols: number;
  readonly columnWidth: number;
  readonly columnGap: number;
  readonly columnStep: number;
  readonly charStep: number;
  readonly bodyRect: Rect;
}

export interface VerticalPlacedItem {
  readonly text: string;
  readonly script: TextScript;
  /** 0-indexed column from RIGHT to LEFT */
  readonly colIndex: number;
  readonly x: number;
  readonly y: number;
  readonly rotationRad?: number;
  readonly scaleX?: number;
  /** Vertical top/bottom extent for stanza centering calculation */
  readonly visualTop: number;
  readonly visualBottom: number;
  readonly kind: 'cjk' | 'punct' | 'latin-sideways' | 'latin-tcy' | 'latin-upright';
}

export interface VerticalBuiltPage {
  readonly pageIndex: number;
  readonly geometry: VerticalPageGeometry;
  readonly skippedColumns: readonly number[];
  readonly items: readonly VerticalPlacedItem[];
}

export interface VerticalLayoutOptions {
  readonly aspectLayout: AspectRatioLayoutSpec;
  readonly verticalCfg: VerticalBodyLayout;
  readonly bodyStyle: TextRenderStyle;
  readonly strategy: PaginationStrategy;
  readonly measurer: FontMeasurer;
  readonly customFonts?: Readonly<Record<string, FontMetadata>>;
}

interface MutableVerticalPage {
  readonly pageIndex: number;
  readonly geometry: VerticalPageGeometry;
  readonly skippedColumns: Set<number>;
  readonly items: VerticalPlacedItem[];
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Checks whether a Latin/numeric token qualifies for Tate-chu-yoko (纵中横):
 * 1–4 character short numbers, ratios, or short abbreviations (e.g., 2026, AI, No.1, 3:4, 12).
 */
export function isTateChuYokoCandidate(word: string): boolean {
  if (word.length === 0 || word.length > 4) return false;
  if (/^[0-9]+([.:/-][0-9]+)?$/.test(word)) return true;
  if (/^[A-Za-z0-9]{1,3}$/.test(word)) return true;
  if (/^[A-Za-z]{1,2}\.?[0-9]{1,2}$/.test(word)) return true;
  return false;
}

/**
 * Computes right-to-left vertical column geometry aligned to `ruled-vertical` paper patterns
 * (`columnStep = lineHeight + columnGap`). Continuation pages reclaim title vertical space.
 */
export function resolveVerticalPageGeometry(
  aspectLayout: AspectRatioLayoutSpec,
  verticalCfg: VerticalBodyLayout,
  bodyStyle: TextRenderStyle,
  pageIndex: number,
): VerticalPageGeometry {
  const baseRect = aspectLayout.bodyBounds;
  let bodyRect: Rect = baseRect;
  if (pageIndex > 0 && aspectLayout.title) {
    const topY = Math.min(baseRect.y, aspectLayout.title.bounds.y);
    const bottomY = baseRect.y + baseRect.height;
    bodyRect = {
      x: baseRect.x,
      y: topY,
      width: baseRect.width,
      height: Math.max(baseRect.height, bottomY - topY),
    };
  }

  const columnWidth = bodyStyle.lineHeight;
  const columnGap = verticalCfg.columnGap;
  const columnStep = columnWidth + columnGap;
  const cols = Math.max(1, Math.floor(bodyRect.width / columnStep));
  const charStep = bodyStyle.fontSize + (bodyStyle.letterSpacing ?? 0);

  return {
    pageIndex,
    cols,
    columnWidth,
    columnGap,
    columnStep,
    charStep,
    bodyRect,
  };
}

/**
 * Returns the horizontal lane [left, right] and optical center X of column `colIndex` (0 = rightmost).
 */
export function getVerticalColumnMetrics(
  geometry: VerticalPageGeometry,
  colIndex: number,
): { readonly left: number; readonly right: number; readonly centerX: number } {
  const rightEdge = geometry.bodyRect.x + geometry.bodyRect.width;
  const right = rightEdge - colIndex * geometry.columnStep;
  const left = right - geometry.columnStep;
  const centerX = right - geometry.columnStep / 2;
  return {
    left: round3(left),
    right: round3(right),
    centerX: round3(centerX),
  };
}

function computeSkippedColumns(
  geometry: VerticalPageGeometry,
  activeImages: readonly ForegroundImageSpec[],
): Set<number> {
  const skipped = new Set<number>();
  for (const img of activeImages) {
    if (img.interaction !== 'skip') continue;
    const m = normalizeImageMargin(img.margin);
    const imgLeft = img.renderRect.x - m.left;
    const imgRight = img.renderRect.x + img.renderRect.width + m.right;
    const imgTop = img.renderRect.y - m.top;
    const imgBottom = img.renderRect.y + img.renderRect.height + m.bottom;

    // Only skip columns when the image overlaps vertically with bodyRect
    if (
      imgBottom <= geometry.bodyRect.y ||
      imgTop >= geometry.bodyRect.y + geometry.bodyRect.height
    ) {
      continue;
    }

    for (let k = 0; k < geometry.cols; k += 1) {
      const col = getVerticalColumnMetrics(geometry, k);
      if (col.right > imgLeft + 0.001 && col.left < imgRight - 0.001) {
        skipped.add(k);
      }
    }
  }
  return skipped;
}

function isVerticalLineStartProhibited(token: TextToken): boolean {
  if (token.kind === 'cjk-punct-close') return true;
  if (token.kind === 'latin-punct' && LATIN_CLOSE_PUNCT.has(token.text)) return true;
  return false;
}

function splitLongSidewaysWord(
  word: string,
  maxHeight: number,
  latinFont: FontSpec,
  measurer: FontMeasurer,
): { readonly head: string; readonly tail: string; readonly width: number } {
  const chars = Array.from(word);
  let bestCount = 1;
  let bestWidth = measurer.measure(chars[0] as string, latinFont).width;

  for (let i = 2; i <= chars.length; i += 1) {
    const candidate = chars.slice(0, i).join('');
    const w = measurer.measure(candidate, latinFont).width;
    if (w <= maxHeight) {
      bestCount = i;
      bestWidth = w;
    } else {
      break;
    }
  }

  return {
    head: chars.slice(0, bestCount).join(''),
    tail: chars.slice(bestCount).join(''),
    width: bestWidth,
  };
}

function runVerticalPass(
  paragraphs: readonly TextParagraph[],
  options: VerticalLayoutOptions,
  forcedLastPageIndex?: number,
): MutableVerticalPage[] {
  const { aspectLayout, verticalCfg, bodyStyle, strategy, measurer, customFonts } = options;

  const cjkMeta = formatStyleFontForScript(bodyStyle, 'cjk', customFonts);
  const latinMeta = formatStyleFontForScript(bodyStyle, 'latin', customFonts);
  const cjkFontMeta = resolveFontMetadata(bodyStyle.cjkFontId, customFonts);
  const hasVerticalPunct = cjkFontMeta.hasVerticalPunctuation !== false;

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

  const getActiveSkipImages = (pageIndex: number): ForegroundImageSpec[] => {
    const totalForCheck = forcedLastPageIndex !== undefined ? forcedLastPageIndex + 1 : undefined;
    return aspectLayout.foregroundImages.filter((img) => {
      if (img.interaction !== 'skip') return false;
      if (img.pageScope === 'last') {
        return forcedLastPageIndex !== undefined && pageIndex === forcedLastPageIndex;
      }
      return matchesForegroundPageScope(img.pageScope, pageIndex, totalForCheck);
    });
  };

  const createPage = (pageIndex: number): MutableVerticalPage => {
    const geometry = resolveVerticalPageGeometry(aspectLayout, verticalCfg, bodyStyle, pageIndex);
    const activeImages = getActiveSkipImages(pageIndex);
    const skippedColumns = computeSkippedColumns(geometry, activeImages);
    return {
      pageIndex,
      geometry,
      skippedColumns,
      items: [],
    };
  };

  const pages: MutableVerticalPage[] = [createPage(0)];
  let pageIdx = 0;
  let colIdx = 0;
  let cursorY = 0;

  const currentPage = (): MutableVerticalPage => pages[pageIdx] as MutableVerticalPage;

  const findNextWritableCol = (page: MutableVerticalPage, fromCol: number): number | null => {
    for (let k = Math.max(0, fromCol); k < page.geometry.cols; k += 1) {
      if (!page.skippedColumns.has(k)) return k;
    }
    return null;
  };

  const startNewPage = (): void => {
    pageIdx += 1;
    pages.push(createPage(pageIdx));
    colIdx = 0;
    cursorY = currentPage().geometry.bodyRect.y;
  };

  const initFirstColumnOnCurrentPage = (): void => {
    while (true) {
      const page = currentPage();
      const nextCol = findNextWritableCol(page, colIdx);
      if (nextCol !== null) {
        colIdx = nextCol;
        cursorY = page.geometry.bodyRect.y;
        return;
      }
      // If an empty page has all columns skipped, force col 0 for forward progress
      if (page.items.length === 0) {
        colIdx = 0;
        cursorY = page.geometry.bodyRect.y;
        return;
      }
      startNewPage();
    }
  };

  const advanceToNextColumn = (): void => {
    colIdx += 1;
    initFirstColumnOnCurrentPage();
  };

  // Initialize cursor on page 0
  initFirstColumnOnCurrentPage();

  const placeSingleParagraph = (
    para: TextParagraph,
    isFirstOnPageOrDoc: boolean,
    prevStanza: number,
  ): void => {
    const tokens = tokenizeText(para.text).filter((t) => t.kind !== 'newline');
    if (tokens.length === 0) return;

    if (!isFirstOnPageOrDoc) {
      advanceToNextColumn();
      // Blank-line stanza separator leaves 1 empty column between stanzas on the same page
      if (para.stanzaIndex !== prevStanza && currentPage().items.length > 0) {
        const nextAfterSpacer = findNextWritableCol(currentPage(), colIdx + 1);
        if (nextAfterSpacer !== null) {
          colIdx = nextAfterSpacer;
          cursorY = currentPage().geometry.bodyRect.y;
        } else {
          startNewPage();
          initFirstColumnOnCurrentPage();
        }
      }
    }

    const fontSize = bodyStyle.fontSize;
    let placedInCurrentCol = 0;
    const colState: {
      prevColRef: {
        pageIndex: number;
        colIndex: number;
        bottomY: number;
        hangCount: number;
      } | null;
    } = { prevColRef: null };

    const wrapColumnWithinParagraph = (): void => {
      if (placedInCurrentCol > 0) {
        colState.prevColRef = {
          pageIndex: pageIdx,
          colIndex: colIdx,
          bottomY: cursorY,
          hangCount: 0,
        };
      }
      advanceToNextColumn();
      placedInCurrentCol = 0;
    };

    const maxColumnBottom = (): number => {
      const rect = currentPage().geometry.bodyRect;
      return rect.y + rect.height;
    };

    const sideSpaceGap = Math.max(4, fontSize * 0.25);

    for (let ti = 0; ti < tokens.length; ti += 1) {
      const token = tokens[ti] as TextToken;

      if (token.kind === 'whitespace') {
        // Preserve compact gap between consecutive sideways Latin words
        const prevToken = ti > 0 ? tokens[ti - 1] : undefined;
        const nextToken = ti + 1 < tokens.length ? tokens[ti + 1] : undefined;
        if (
          prevToken?.script === 'latin' &&
          nextToken?.script === 'latin' &&
          placedInCurrentCol > 0 &&
          verticalCfg.englishOrientation !== 'upright'
        ) {
          cursorY += sideSpaceGap;
        }
        continue;
      }

      // Check hanging closing punctuation when starting a wrapped continuation column
      const prevRef = colState.prevColRef;
      if (
        placedInCurrentCol === 0 &&
        prevRef !== null &&
        prevRef.hangCount < 1 &&
        isVerticalLineStartProhibited(token)
      ) {
        const targetPage = pages[prevRef.pageIndex] as MutableVerticalPage;
        const colMetrics = getVerticalColumnMetrics(targetPage.geometry, prevRef.colIndex);
        const resolved = resolveVerticalPunctuation(
          token.text,
          verticalCfg.punctuationStyle,
          hasVerticalPunct,
        );
        const glyph = resolved?.glyphs[0] ?? token.text;
        const dx = (resolved?.dxEm ?? 0) * fontSize;
        const dy = (resolved?.dyEm ?? 0) * fontSize;
        const w = measurer.measure(glyph, token.script === 'latin' ? latinFont : cjkFont).width;
        const topY = prevRef.bottomY;
        const x = resolved?.rotate90
          ? round3(colMetrics.centerX - 0.32 * fontSize)
          : round3(colMetrics.centerX - w / 2 + dx);
        const y = resolved?.rotate90
          ? round3(topY + Math.max(0, (fontSize - w) / 2))
          : round3(topY + fontSize * 0.82 + cjkMeta.baselineOffsetPx + dy);

        targetPage.items.push({
          text: glyph,
          script: token.script,
          colIndex: prevRef.colIndex,
          x,
          y,
          ...(resolved?.rotate90 ? { rotationRad: Math.PI / 2 } : {}),
          visualTop: topY,
          visualBottom: topY + fontSize,
          kind: 'punct',
        });
        prevRef.hangCount += 1;
        prevRef.bottomY += targetPage.geometry.charStep;
        continue;
      }

      // Mapped vertical punctuation (including ——, ……, brackets, quotes, regional commas/periods)
      const mappedPunct = resolveVerticalPunctuation(
        token.text,
        verticalCfg.punctuationStyle,
        hasVerticalPunct,
      );
      if (mappedPunct) {
        const totalHeightNeeded =
          mappedPunct.glyphs.length * currentPage().geometry.charStep -
          (bodyStyle.letterSpacing ?? 0);

        if (cursorY + totalHeightNeeded > maxColumnBottom() + 0.001 && placedInCurrentCol > 0) {
          wrapColumnWithinParagraph();
        }
        // Avoid stranding an opening bracket at the very bottom of a column
        if (
          token.kind === 'cjk-punct-open' &&
          cursorY + currentPage().geometry.charStep * 2 > maxColumnBottom() + 0.001 &&
          ti + 1 < tokens.length &&
          placedInCurrentCol > 0
        ) {
          wrapColumnWithinParagraph();
        }

        const page = currentPage();
        const colMetrics = getVerticalColumnMetrics(page.geometry, colIdx);
        for (const glyph of mappedPunct.glyphs) {
          const w = measurer.measure(glyph, cjkFont).width;
          const cellTop = cursorY;
          const x = mappedPunct.rotate90
            ? round3(colMetrics.centerX - 0.32 * fontSize)
            : round3(colMetrics.centerX - w / 2 + mappedPunct.dxEm * fontSize);
          const y = mappedPunct.rotate90
            ? round3(cellTop + Math.max(0, (fontSize - w) / 2))
            : round3(
                cellTop + fontSize * 0.82 + cjkMeta.baselineOffsetPx + mappedPunct.dyEm * fontSize,
              );

          page.items.push({
            text: glyph,
            script: 'cjk',
            colIndex: colIdx,
            x,
            y,
            ...(mappedPunct.rotate90 ? { rotationRad: Math.PI / 2 } : {}),
            visualTop: cellTop,
            visualBottom: cellTop + fontSize,
            kind: 'punct',
          });
          cursorY += page.geometry.charStep;
          placedInCurrentCol += 1;
        }
        continue;
      }

      // Latin words / numbers (ADR-006: 'sideways' | 'tate-chu-yoko' | 'upright')
      if (token.kind === 'latin-word' || token.kind === 'latin-punct') {
        const orientation = verticalCfg.englishOrientation;

        // 1. Tate-chu-yoko for short 1–4 char numbers/abbreviations
        if (
          orientation === 'tate-chu-yoko' &&
          token.kind === 'latin-word' &&
          isTateChuYokoCandidate(token.text)
        ) {
          if (cursorY + fontSize > maxColumnBottom() + 0.001 && placedInCurrentCol > 0) {
            wrapColumnWithinParagraph();
          }
          const page = currentPage();
          const colMetrics = getVerticalColumnMetrics(page.geometry, colIdx);
          const rawWidth = measurer.measure(token.text, latinFont).width;
          const maxTcyWidth = Math.min(page.geometry.columnWidth, fontSize * 1.15);
          const scaleX = rawWidth > maxTcyWidth ? round3(Math.max(0.5, maxTcyWidth / rawWidth)) : 1;
          const scaledWidth = rawWidth * scaleX;
          const cellTop = cursorY;

          page.items.push({
            text: token.text,
            script: 'latin',
            colIndex: colIdx,
            x: round3(colMetrics.centerX - scaledWidth / 2),
            y: round3(cellTop + fontSize * 0.82 + latinMeta.baselineOffsetPx),
            ...(scaleX !== 1 ? { scaleX } : {}),
            visualTop: cellTop,
            visualBottom: cellTop + fontSize,
            kind: 'latin-tcy',
          });
          cursorY += page.geometry.charStep;
          placedInCurrentCol += 1;
          continue;
        }

        // 2. Upright stacked letters (decorative option)
        if (orientation === 'upright') {
          for (const ch of Array.from(token.text)) {
            if (cursorY + fontSize > maxColumnBottom() + 0.001 && placedInCurrentCol > 0) {
              wrapColumnWithinParagraph();
            }
            const page = currentPage();
            const colMetrics = getVerticalColumnMetrics(page.geometry, colIdx);
            const w = measurer.measure(ch, latinFont).width;
            const cellTop = cursorY;
            page.items.push({
              text: ch,
              script: 'latin',
              colIndex: colIdx,
              x: round3(colMetrics.centerX - w / 2),
              y: round3(cellTop + fontSize * 0.82 + latinMeta.baselineOffsetPx),
              visualTop: cellTop,
              visualBottom: cellTop + fontSize,
              kind: 'latin-upright',
            });
            cursorY += page.geometry.charStep;
            placedInCurrentCol += 1;
          }
          continue;
        }

        // 3. Standard clockwise 90° sideways continuous word (default for sideways & long words in tate-chu-yoko)
        let remaining = token.text;
        const cjkLatinPad = Math.max(3, fontSize * 0.16);
        const prevToken = ti > 0 ? tokens[ti - 1] : undefined;
        if (prevToken?.script === 'cjk' && placedInCurrentCol > 0) {
          cursorY += cjkLatinPad;
        }

        while (remaining.length > 0) {
          const w = measurer.measure(remaining, latinFont).width;
          const availHeight = maxColumnBottom() - cursorY;
          const fullColHeight = currentPage().geometry.bodyRect.height;

          if (w <= availHeight + 0.001) {
            const page = currentPage();
            const colMetrics = getVerticalColumnMetrics(page.geometry, colIdx);
            const wordTop = cursorY;
            page.items.push({
              text: remaining,
              script: 'latin',
              colIndex: colIdx,
              x: round3(colMetrics.centerX - 0.32 * fontSize),
              y: round3(wordTop),
              rotationRad: Math.PI / 2,
              visualTop: wordTop,
              visualBottom: wordTop + w,
              kind: 'latin-sideways',
            });
            cursorY += w + (bodyStyle.letterSpacing ?? 0);
            placedInCurrentCol += 1;
            remaining = '';
            break;
          }

          // Fits on a fresh column: wrap whole word without breaking
          if (w <= fullColHeight + 0.001 && placedInCurrentCol > 0) {
            wrapColumnWithinParagraph();
            continue;
          }

          // Ultra-long word exceeding a full column height: split cleanly across columns
          if (availHeight < fontSize * 2 && placedInCurrentCol > 0) {
            wrapColumnWithinParagraph();
            continue;
          }
          const activeAvail = Math.max(fontSize, maxColumnBottom() - cursorY);
          const chunk = splitLongSidewaysWord(remaining, activeAvail, latinFont, measurer);
          const page = currentPage();
          const colMetrics = getVerticalColumnMetrics(page.geometry, colIdx);
          const wordTop = cursorY;
          page.items.push({
            text: chunk.head,
            script: 'latin',
            colIndex: colIdx,
            x: round3(colMetrics.centerX - 0.32 * fontSize),
            y: round3(wordTop),
            rotationRad: Math.PI / 2,
            visualTop: wordTop,
            visualBottom: wordTop + chunk.width,
            kind: 'latin-sideways',
          });
          cursorY += chunk.width + (bodyStyle.letterSpacing ?? 0);
          placedInCurrentCol += 1;
          remaining = chunk.tail;
          if (remaining.length > 0) {
            wrapColumnWithinParagraph();
          }
        }

        const nextToken = ti + 1 < tokens.length ? tokens[ti + 1] : undefined;
        if (nextToken?.script === 'cjk') {
          cursorY += cjkLatinPad;
        }
        continue;
      }

      // Standard CJK character (upright, centered on colCenterX)
      if (cursorY + fontSize > maxColumnBottom() + 0.001 && placedInCurrentCol > 0) {
        wrapColumnWithinParagraph();
      }
      const page = currentPage();
      const colMetrics = getVerticalColumnMetrics(page.geometry, colIdx);
      const w = measurer.measure(token.text, cjkFont).width;
      const cellTop = cursorY;

      page.items.push({
        text: token.text,
        script: 'cjk',
        colIndex: colIdx,
        x: round3(colMetrics.centerX - w / 2),
        y: round3(cellTop + fontSize * 0.82 + cjkMeta.baselineOffsetPx),
        visualTop: cellTop,
        visualBottom: cellTop + fontSize,
        kind: 'cjk',
      });
      cursorY += page.geometry.charStep;
      placedInCurrentCol += 1;
    }
  };

  // Helper to estimate how many columns a paragraph or stanza needs on a fresh page
  const estimateColsOnFreshPage = (group: readonly TextParagraph[]): number => {
    const probe = runVerticalPass(group, { ...options, strategy: 'greedy' }, undefined);
    if (probe.length > 1) return Number.POSITIVE_INFINITY;
    const p0 = probe[0];
    if (!p0 || p0.items.length === 0) return 0;
    const usedCols = new Set(p0.items.map((it) => it.colIndex));
    return usedCols.size;
  };

  const countRemainingWritableCols = (includeSpacer: boolean): number => {
    const page = currentPage();
    if (page.items.length === 0) {
      let count = 0;
      for (let k = colIdx; k < page.geometry.cols; k += 1) {
        if (!page.skippedColumns.has(k)) count += 1;
      }
      return count;
    }
    const startFrom = colIdx + 1 + (includeSpacer ? 1 : 0);
    let count = 0;
    for (let k = startFrom; k < page.geometry.cols; k += 1) {
      if (!page.skippedColumns.has(k)) count += 1;
    }
    return count;
  };

  let lastStanza = -1;
  let placedAnyOnPage = false;

  if (strategy === 'greedy') {
    for (const para of paragraphs) {
      placeSingleParagraph(para, !placedAnyOnPage, lastStanza);
      placedAnyOnPage = currentPage().items.length > 0;
      lastStanza = para.stanzaIndex;
    }
  } else if (strategy === 'paragraph') {
    for (const para of paragraphs) {
      if (placedAnyOnPage && currentPage().items.length > 0) {
        const needed = estimateColsOnFreshPage([para]);
        const remaining = countRemainingWritableCols(para.stanzaIndex !== lastStanza);
        if (needed <= currentPage().geometry.cols && needed > remaining) {
          startNewPage();
          initFirstColumnOnCurrentPage();
          placedAnyOnPage = false;
        }
      }
      placeSingleParagraph(para, !placedAnyOnPage, lastStanza);
      placedAnyOnPage = currentPage().items.length > 0;
      lastStanza = para.stanzaIndex;
    }
  } else {
    // stanza pagination (keeps each poem stanza intact on one page whenever it fits)
    let i = 0;
    while (i < paragraphs.length) {
      const stanzaId = (paragraphs[i] as TextParagraph).stanzaIndex;
      const group: TextParagraph[] = [];
      while (i < paragraphs.length && (paragraphs[i] as TextParagraph).stanzaIndex === stanzaId) {
        group.push(paragraphs[i] as TextParagraph);
        i += 1;
      }
      if (placedAnyOnPage && currentPage().items.length > 0) {
        const needed = estimateColsOnFreshPage(group);
        const remaining = countRemainingWritableCols(true);
        if (needed <= currentPage().geometry.cols && needed > remaining) {
          startNewPage();
          initFirstColumnOnCurrentPage();
          placedAnyOnPage = false;
        }
      }
      for (const para of group) {
        placeSingleParagraph(para, !placedAnyOnPage, lastStanza);
        placedAnyOnPage = currentPage().items.length > 0;
        lastStanza = para.stanzaIndex;
      }
    }
  }

  // Apply poetryAlign: 'center' by vertically centering the poetry block while keeping column top edges aligned
  if (verticalCfg.poetryAlign === 'center') {
    for (const page of pages) {
      if (page.items.length === 0) continue;
      let minTop = Number.POSITIVE_INFINITY;
      let maxBottom = Number.NEGATIVE_INFINITY;
      for (const it of page.items) {
        if (it.visualTop < minTop) minTop = it.visualTop;
        if (it.visualBottom > maxBottom) maxBottom = it.visualBottom;
      }
      const blockHeight = maxBottom - minTop;
      const shiftY = Math.max(0, (page.geometry.bodyRect.height - blockHeight) / 2);
      if (shiftY > 0.5) {
        for (let idx = 0; idx < page.items.length; idx += 1) {
          const it = page.items[idx] as VerticalPlacedItem;
          page.items[idx] = {
            ...it,
            y: round3(it.y + shiftY),
            visualTop: round3(it.visualTop + shiftY),
            visualBottom: round3(it.visualBottom + shiftY),
          };
        }
      }
    }
  }

  return pages;
}

/**
 * Paginates paragraphs into right-to-left vertical poetry/prose pages (`vertical-rl`),
 * resolving `pageScope: 'last'` whole-column skip images cleanly without overlap.
 */
export function layoutVerticalPages(
  paragraphs: readonly TextParagraph[],
  options: VerticalLayoutOptions,
): VerticalBuiltPage[] {
  const hasLastSkip = options.aspectLayout.foregroundImages.some(
    (img) => img.interaction === 'skip' && img.pageScope === 'last',
  );

  const convert = (pages: MutableVerticalPage[]): VerticalBuiltPage[] =>
    pages.map((p) => ({
      pageIndex: p.pageIndex,
      geometry: p.geometry,
      skippedColumns: Array.from(p.skippedColumns).sort((a, b) => a - b),
      items: p.items,
    }));

  const pass1 = runVerticalPass(paragraphs, options, undefined);
  if (!hasLastSkip) {
    return convert(pass1);
  }

  const candidateLastIdx = pass1.length - 1;
  const pass2 = runVerticalPass(paragraphs, options, candidateLastIdx);
  if (pass2.length === pass1.length) {
    return convert(pass2);
  }

  const pass3 = runVerticalPass(paragraphs, options, pass2.length - 1);
  return convert(pass3);
}

/**
 * Converts placed vertical items on a page into standard TextRunCommand[].
 */
export function buildVerticalTextCommands(
  page: VerticalBuiltPage,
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
      ...(item.rotationRad !== undefined ? { rotationRad: item.rotationRad } : {}),
      ...(item.scaleX !== undefined ? { scaleX: item.scaleX } : {}),
      role: 'body',
    };
  });
}
