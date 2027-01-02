// SPDX-License-Identifier: Apache-2.0

import { formatStyleFontForScript } from '../fonts/registry.js';
import type {
  DocumentRenderIR,
  ImageDrawCommand,
  PageRenderIR,
  PaperPatternCommand,
  RenderCommand,
  TextRunCommand,
} from '../ir/render.js';
import { CanvasFontMeasurer } from '../measurer/canvas.js';
import { MockFontMeasurer } from '../measurer/mock.js';
import type { FontMeasurer } from '../measurer/types.js';
import { getCanvasPreset } from '../presets/canvas.js';
import type {
  AspectRatioLayoutSpec,
  ForegroundImageSpec,
  PageNumberNumeral,
  PageNumberSpec,
  PaginationStrategy,
  Rect,
} from '../schema/template.js';
import { validateTemplateSchema } from '../schema/validator.js';
import { splitIntoParagraphs } from '../tokenizer/segmenter.js';
import { expandJustifiedRuns } from './clreq.js';
import { buildGridLinesCommand, buildGridTextCommands, layoutGridPages } from './grid-layouter.js';
import { MeasurerHorizontalBreaker } from './measurer-breaker.js';
import {
  computeHorizontalLineSlot,
  type HorizontalSlot,
  matchesForegroundPageScope,
  normalizeImageMargin,
  resolveForegroundImageSrc,
} from './obstacles.js';
import { canUsePretextInRuntime, PretextHorizontalBreaker } from './pretext-breaker.js';
import type {
  HorizontalLineBreaker,
  LaidOutLine,
  LaidOutParagraph,
  LayoutDocumentInput,
  ParagraphLineCursor,
} from './types.js';
import { buildVerticalTextCommands, layoutVerticalPages } from './vertical-layouter.js';

interface PageBodyItem {
  readonly line: LaidOutLine;
  readonly y: number;
  readonly slotX: number;
  readonly slotWidth: number;
}

interface BuiltPage {
  readonly bodyRect: Rect;
  readonly items: PageBodyItem[];
}

function toRoman(num: number): string {
  const table: ReadonlyArray<[number, string]> = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let n = Math.max(1, Math.floor(num));
  let out = '';
  for (const [val, sym] of table) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

export function toChineseNumeral(num: number): string {
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const n = Math.max(1, Math.floor(num));
  if (n < 10) return digits[n] as string;
  if (n < 20) return `十${n % 10 === 0 ? '' : (digits[n % 10] as string)}`;
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const ones = n % 10;
    return `${digits[tens] as string}十${ones === 0 ? '' : (digits[ones] as string)}`;
  }
  if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const rem = n % 100;
    if (rem === 0) return `${digits[hundreds] as string}百`;
    if (rem < 10) return `${digits[hundreds] as string}百零${digits[rem] as string}`;
    const tens = Math.floor(rem / 10);
    const ones = rem % 10;
    return `${digits[hundreds] as string}百${digits[tens] as string}十${ones === 0 ? '' : (digits[ones] as string)}`;
  }
  return String(n);
}

function formatSinglePageNumber(num: number, numeral: PageNumberNumeral): string {
  switch (numeral) {
    case 'arabic':
      return String(num);
    case 'roman':
      return toRoman(num);
    case 'chinese':
      return toChineseNumeral(num);
  }
}

export function formatPageNumber(
  pageIndex: number,
  totalPages: number,
  format: PageNumberSpec['format'],
  numeral: PageNumberNumeral = 'arabic',
  pattern?: string,
): string {
  const currentStr = formatSinglePageNumber(pageIndex + 1, numeral);
  const totalStr = formatSinglePageNumber(totalPages, numeral);
  const resolvedPattern =
    pattern ??
    (format === 'current-total'
      ? numeral === 'chinese'
        ? '第{current}页，共{total}页'
        : '{current} / {total}'
      : '{current}');
  return resolvedPattern.replaceAll('{current}', currentStr).replaceAll('{total}', totalStr);
}

export function computePatternClipOutRects(
  foregroundImages: readonly ForegroundImageSpec[],
  emittedImageIds: ReadonlySet<string>,
  pageIndex: number,
  totalPages: number,
): Rect[] {
  const clipOutRects: Rect[] = [];
  for (const img of foregroundImages) {
    if (!emittedImageIds.has(img.id)) continue;
    if (img.interaction === 'overlay') continue;
    if (!matchesForegroundPageScope(img.pageScope, pageIndex, totalPages)) continue;
    const m = normalizeImageMargin(img.margin);
    clipOutRects.push({
      x: img.renderRect.x - m.left,
      y: img.renderRect.y - m.top,
      width: img.renderRect.width + m.left + m.right,
      height: img.renderRect.height + m.top + m.bottom,
    });
  }
  return clipOutRects;
}

function getBodyRectForPage(layout: AspectRatioLayoutSpec, pageIndex: number): Rect {
  if (pageIndex === 0 || !layout.title) {
    return layout.bodyBounds;
  }
  // Continuation pages reclaim top space occupied by page-1 title cleanly.
  const topY = Math.min(layout.bodyBounds.y, layout.title.bounds.y);
  const bottomY = layout.bodyBounds.y + layout.bodyBounds.height;
  return {
    x: layout.bodyBounds.x,
    y: topY,
    width: layout.bodyBounds.width,
    height: Math.max(layout.bodyBounds.height, bottomY - topY),
  };
}

export interface PaginateOptions {
  readonly strategy: PaginationStrategy;
  readonly lineHeight: number;
  readonly paragraphGap: number;
  readonly stanzaGap: number;
  readonly minOrphanLines: number;
  readonly minWidowLines: number;
  readonly getPageRect: (pageIndex: number) => Rect;
}

/**
 * Forward deterministic fixed-width paginator implementing 'greedy', 'paragraph', and 'stanza'
 * strategies (kept for direct unit testing & non-obstacle flows).
 */
export function paginateParagraphs(
  paragraphs: readonly LaidOutParagraph[],
  options: PaginateOptions,
): BuiltPage[] {
  const pages: BuiltPage[] = [];

  const startNewPage = (): { page: BuiltPage; cursorY: number; maxY: number } => {
    const pageIndex = pages.length;
    const bodyRect = options.getPageRect(pageIndex);
    const page: BuiltPage = { bodyRect, items: [] };
    pages.push(page);
    return { page, cursorY: bodyRect.y, maxY: bodyRect.y + bodyRect.height };
  };

  let state = startNewPage();
  let lastStanzaIndex: number | undefined;

  const gapBeforeParagraph = (stanzaIndex: number): number => {
    if (state.page.items.length === 0) return 0;
    if (lastStanzaIndex !== undefined && stanzaIndex !== lastStanzaIndex) {
      return options.stanzaGap;
    }
    return options.paragraphGap;
  };

  const placeParagraphGreedy = (para: LaidOutParagraph): void => {
    const lines = para.lines;
    if (lines.length === 0) return;

    let idx = 0;
    let gap = gapBeforeParagraph(para.stanzaIndex);

    while (idx < lines.length) {
      const remainingHeight = state.maxY - (state.cursorY + gap);
      const fitCount = Math.floor(remainingHeight / options.lineHeight);

      if (fitCount <= 0) {
        if (state.page.items.length > 0) {
          state = startNewPage();
          gap = 0;
          continue;
        }
        state.page.items.push({
          line: lines[idx] as LaidOutLine,
          y: state.cursorY,
          slotX: state.page.bodyRect.x,
          slotWidth: state.page.bodyRect.width,
        });
        state.cursorY += options.lineHeight;
        idx += 1;
        gap = 0;
        continue;
      }

      const remainingLines = lines.length - idx;

      if (
        idx === 0 &&
        state.page.items.length > 0 &&
        remainingLines > fitCount &&
        fitCount < options.minOrphanLines
      ) {
        state = startNewPage();
        gap = 0;
        continue;
      }

      let take = Math.min(fitCount, remainingLines);

      const leftOver = remainingLines - take;
      if (leftOver > 0 && leftOver < options.minWidowLines) {
        const adjustedTake = remainingLines - options.minWidowLines;
        if (adjustedTake >= options.minOrphanLines) {
          take = adjustedTake;
        } else if (state.page.items.length > 0 && idx === 0) {
          state = startNewPage();
          gap = 0;
          continue;
        }
      }

      state.cursorY += gap;
      gap = 0;
      for (let k = 0; k < take; k += 1) {
        state.page.items.push({
          line: lines[idx + k] as LaidOutLine,
          y: state.cursorY,
          slotX: state.page.bodyRect.x,
          slotWidth: state.page.bodyRect.width,
        });
        state.cursorY += options.lineHeight;
      }
      idx += take;

      if (idx < lines.length) {
        state = startNewPage();
        gap = 0;
      }
    }

    lastStanzaIndex = para.stanzaIndex;
  };

  if (options.strategy === 'greedy') {
    for (const para of paragraphs) {
      placeParagraphGreedy(para);
    }
    return pages;
  }

  if (options.strategy === 'paragraph') {
    for (const para of paragraphs) {
      if (para.lines.length === 0) continue;
      const neededHeight = para.lines.length * options.lineHeight;
      const gap = gapBeforeParagraph(para.stanzaIndex);
      if (state.page.items.length > 0 && state.cursorY + gap + neededHeight > state.maxY + 0.001) {
        state = startNewPage();
      }
      placeParagraphGreedy(para);
    }
    return pages;
  }

  let i = 0;
  while (i < paragraphs.length) {
    const stanzaId = (paragraphs[i] as LaidOutParagraph).stanzaIndex;
    const group: LaidOutParagraph[] = [];
    while (i < paragraphs.length && (paragraphs[i] as LaidOutParagraph).stanzaIndex === stanzaId) {
      group.push(paragraphs[i] as LaidOutParagraph);
      i += 1;
    }

    const totalLines = group.reduce((sum, p) => sum + p.lines.length, 0);
    const internalGaps = Math.max(0, group.length - 1) * options.paragraphGap;
    const stanzaHeight = totalLines * options.lineHeight + internalGaps;
    const leadingGap = gapBeforeParagraph(stanzaId);

    if (
      state.page.items.length > 0 &&
      state.cursorY + leadingGap + stanzaHeight > state.maxY + 0.001
    ) {
      state = startNewPage();
    }

    for (const para of group) {
      placeParagraphGreedy(para);
    }
  }

  return pages;
}

interface PreparedParagraphStream {
  readonly stanzaIndex: number;
  readonly cursor: ParagraphLineCursor;
}

interface VariableWidthPaginateOptions extends PaginateOptions {
  readonly getLineSlot: (
    pageIndex: number,
    bodyRect: Rect,
    yTop: number,
    yBottom: number,
  ) => HorizontalSlot | null;
}

/**
 * Variable-width forward deterministic paginator supporting per-line single-side wrap and skip
 * obstacles across all 3 pagination strategies (greedy / paragraph / stanza).
 */
function paginateVariableWidthParagraphs(
  streams: readonly PreparedParagraphStream[],
  options: VariableWidthPaginateOptions,
): BuiltPage[] {
  const pages: BuiltPage[] = [];

  const startNewPage = (): {
    pageIndex: number;
    page: BuiltPage;
    cursorY: number;
    maxY: number;
  } => {
    const pageIndex = pages.length;
    const bodyRect = options.getPageRect(pageIndex);
    const page: BuiltPage = { bodyRect, items: [] };
    pages.push(page);
    return { pageIndex, page, cursorY: bodyRect.y, maxY: bodyRect.y + bodyRect.height };
  };

  let state = startNewPage();
  let lastStanzaIndex: number | undefined;

  const gapBeforeParagraph = (stanzaIndex: number): number => {
    if (state.page.items.length === 0) return 0;
    if (lastStanzaIndex !== undefined && stanzaIndex !== lastStanzaIndex) {
      return options.stanzaGap;
    }
    return options.paragraphGap;
  };

  /**
   * Simulates laying out a group of paragraphs on the current page from startY to check if the
   * entire group fits without spilling onto a new page.
   */
  const tryFitGroupOnCurrentPage = (
    group: readonly PreparedParagraphStream[],
    leadingGap: number,
  ): { fits: boolean; items: PageBodyItem[]; endY: number } => {
    let y = state.cursorY + leadingGap;
    const placed: PageBodyItem[] = [];

    for (let g = 0; g < group.length; g += 1) {
      if (g > 0) {
        y += options.paragraphGap;
      }
      const probe = (group[g] as PreparedParagraphStream).cursor.clone();
      while (!probe.isDone()) {
        // Advance past blocked rows while preserving lineHeight rhythm
        let slot: HorizontalSlot | null = null;
        while (y + options.lineHeight <= state.maxY + 0.001) {
          slot = options.getLineSlot(
            state.pageIndex,
            state.page.bodyRect,
            y,
            y + options.lineHeight,
          );
          if (slot) break;
          y += options.lineHeight;
        }
        if (!slot) {
          return { fits: false, items: [], endY: y };
        }
        const line = probe.nextLine(slot.width);
        if (!line) break;
        placed.push({ line, y, slotX: slot.x, slotWidth: slot.width });
        y += options.lineHeight;
      }
    }

    return { fits: true, items: placed, endY: y };
  };

  /**
   * Greedily consumes a single paragraph cursor across one or more pages, respecting
   * obstacles, skip rows, and optional minOrphanLines / minWidowLines guards.
   */
  const placeStreamGreedy = (stream: PreparedParagraphStream): void => {
    const cursor = stream.cursor.clone();
    if (cursor.isDone()) return;

    let isParaStart = true;
    let gap = gapBeforeParagraph(stream.stanzaIndex);
    let safetyPages = 0;

    while (!cursor.isDone() && safetyPages < 500) {
      safetyPages += 1;
      const startY = state.cursorY + gap;

      // Collect all available horizontal slots remaining on the current page from startY
      const slots: Array<{ y: number; slot: HorizontalSlot }> = [];
      for (let y = startY; y + options.lineHeight <= state.maxY + 0.001; y += options.lineHeight) {
        const slot = options.getLineSlot(
          state.pageIndex,
          state.page.bodyRect,
          y,
          y + options.lineHeight,
        );
        if (slot) {
          slots.push({ y, slot });
        }
      }

      if (slots.length === 0) {
        if (state.page.items.length > 0) {
          state = startNewPage();
          gap = 0;
          continue;
        }
        // Guaranteed forward progress on an empty page even if obstacles cover full height
        const line = cursor.nextLine(state.page.bodyRect.width);
        if (!line) break;
        state.page.items.push({
          line,
          y: state.cursorY,
          slotX: state.page.bodyRect.x,
          slotWidth: state.page.bodyRect.width,
        });
        state.cursorY += options.lineHeight;
        isParaStart = false;
        gap = 0;
        continue;
      }

      // Trial-consume onto available slots of this page to check orphan/widow thresholds
      const trial = cursor.clone();
      const trialPlaced: PageBodyItem[] = [];
      for (const s of slots) {
        const line = trial.nextLine(s.slot.width);
        if (!line) break;
        trialPlaced.push({ line, y: s.y, slotX: s.slot.x, slotWidth: s.slot.width });
      }

      if (trialPlaced.length === 0) break;

      const finishedParagraph = trial.isDone();
      let takeCount = trialPlaced.length;

      if (!finishedParagraph) {
        // Count how many lines remain if placed on a fresh page (only needed when widow guard > 1)
        let leftOver = 0;
        if (options.minWidowLines > 1) {
          const remProbe = trial.clone();
          const nextRect = options.getPageRect(state.pageIndex + 1);
          while (leftOver < options.minWidowLines && !remProbe.isDone()) {
            const l = remProbe.nextLine(nextRect.width);
            if (!l) break;
            leftOver += 1;
          }
        }

        // Orphan guard
        if (isParaStart && state.page.items.length > 0 && takeCount < options.minOrphanLines) {
          state = startNewPage();
          gap = 0;
          continue;
        }

        // Widow guard
        if (options.minWidowLines > 1 && leftOver > 0 && leftOver < options.minWidowLines) {
          const needPull = options.minWidowLines - leftOver;
          const adjusted = takeCount - needPull;
          if (adjusted >= options.minOrphanLines) {
            takeCount = adjusted;
          } else if (isParaStart && state.page.items.length > 0) {
            state = startNewPage();
            gap = 0;
            continue;
          }
        }
      }

      // Commit takeCount lines from the real cursor
      let lastCommittedY = startY;
      for (let k = 0; k < takeCount; k += 1) {
        const slotEntry = slots[k] as { y: number; slot: HorizontalSlot };
        const line = cursor.nextLine(slotEntry.slot.width);
        if (!line) break;
        state.page.items.push({
          line,
          y: slotEntry.y,
          slotX: slotEntry.slot.x,
          slotWidth: slotEntry.slot.width,
        });
        lastCommittedY = slotEntry.y + options.lineHeight;
      }

      state.cursorY = lastCommittedY;
      isParaStart = false;
      gap = 0;

      if (!cursor.isDone()) {
        state = startNewPage();
      }
    }

    lastStanzaIndex = stream.stanzaIndex;
  };

  if (options.strategy === 'greedy') {
    for (const stream of streams) {
      placeStreamGreedy(stream);
    }
    return pages;
  }

  if (options.strategy === 'paragraph') {
    for (const stream of streams) {
      if (stream.cursor.isDone()) continue;
      const gap = gapBeforeParagraph(stream.stanzaIndex);
      if (state.page.items.length > 0) {
        const trial = tryFitGroupOnCurrentPage([stream], gap);
        if (trial.fits) {
          state.page.items.push(...trial.items);
          state.cursorY = trial.endY;
          lastStanzaIndex = stream.stanzaIndex;
          continue;
        }
        state = startNewPage();
      }
      placeStreamGreedy(stream);
    }
    return pages;
  }

  // Strategy: 'stanza'
  let i = 0;
  while (i < streams.length) {
    const stanzaId = (streams[i] as PreparedParagraphStream).stanzaIndex;
    const group: PreparedParagraphStream[] = [];
    while (i < streams.length && (streams[i] as PreparedParagraphStream).stanzaIndex === stanzaId) {
      group.push(streams[i] as PreparedParagraphStream);
      i += 1;
    }

    const gap = gapBeforeParagraph(stanzaId);
    if (state.page.items.length > 0) {
      const trial = tryFitGroupOnCurrentPage(group, gap);
      if (trial.fits) {
        state.page.items.push(...trial.items);
        state.cursorY = trial.endY;
        lastStanzaIndex = stanzaId;
        continue;
      }
      state = startNewPage();
    }

    for (const stream of group) {
      placeStreamGreedy(stream);
    }
  }

  return pages;
}

function buildAlignedRunsForLine(
  rawLine: LaidOutLine,
  rectX: number,
  rectWidth: number,
  baselineY: number,
  align: 'left' | 'center' | 'right' | 'justify',
  role: 'title' | 'body',
  fill: string,
  stroke: TextRunCommand['stroke'],
): TextRunCommand[] {
  const line = align === 'justify' ? expandJustifiedRuns(rawLine, rectWidth) : rawLine;

  let startX = rectX;
  if (align === 'center') {
    startX = rectX + Math.max(0, (rectWidth - line.width) / 2);
  } else if (align === 'right') {
    startX = rectX + Math.max(0, rectWidth - line.width);
  }

  return line.runs.map((run) => ({
    type: 'text-run',
    text: run.text,
    x: Math.round((startX + run.xOffset) * 1000) / 1000,
    y: Math.round((baselineY + run.baselineOffsetPx) * 1000) / 1000,
    fontFamily: run.fontFamily,
    fontSize: run.fontSize,
    fontWeight: run.fontWeight,
    fontStyle: run.fontStyle,
    fill,
    ...(stroke ? { stroke } : {}),
    role,
  }));
}

/**
 * End-to-end horizontal layout pipeline: validates template, prepares title & body paragraphs,
 * performs single-side obstacle wrapping (rect/circle/polygon), skip-row and overlay handling,
 * applies CLREQ polish, paginates deterministically, and emits complete PageRenderIR[].
 */
export function layoutDocument(input: LayoutDocumentInput): DocumentRenderIR {
  const validation = validateTemplateSchema(input.template);
  if (!validation.ok) {
    const first = validation.errors[0];
    throw new Error(
      `Invalid TemplateSchema (${input.template.id}): ${first ? `${first.path} ${first.message}` : 'unknown error'}`,
    );
  }

  const template = validation.value;
  const ratio = input.aspectRatio ?? template.defaultAspectRatio;
  if (!template.supportedAspectRatios.includes(ratio)) {
    throw new Error(
      `Template "${template.id}" does not support aspect ratio "${ratio}". Supported: ${template.supportedAspectRatios.join(', ')}.`,
    );
  }

  const aspectLayout = template.layouts[ratio];
  if (!aspectLayout) {
    throw new Error(`Missing layout definition for ratio "${ratio}" in template "${template.id}".`);
  }

  const preset = getCanvasPreset(ratio);
  const breaker: HorizontalLineBreaker =
    input.lineBreaker ??
    (input.measurer
      ? new MeasurerHorizontalBreaker(input.measurer)
      : canUsePretextInRuntime()
        ? new PretextHorizontalBreaker()
        : new MeasurerHorizontalBreaker(new MockFontMeasurer()));

  const horizontalCfg =
    template.bodyLayout.mode === 'horizontal'
      ? template.bodyLayout
      : {
          mode: 'horizontal' as const,
          align: 'left' as const,
          paragraphGap: 14,
          firstLineIndentEm: 0,
          clreq: { kinsoku: true, cjkLatinGapEm: 0.2, punctuationSqueeze: false },
        };

  const firstLineIndentPx = (horizontalCfg.firstLineIndentEm ?? 0) * template.bodyStyle.fontSize;
  const minSlotWidth = Math.max(template.bodyStyle.fontSize * 3, 60);

  // Layout title lines (page 0): visual style from top-level titleStyle, geometry/size from aspectLayout.title
  const titleTrimmed = input.title.trim();
  const effectiveTitleStyle =
    template.titleStyle && aspectLayout.title
      ? {
          ...template.titleStyle.style,
          ...(aspectLayout.title.fontSize ? { fontSize: aspectLayout.title.fontSize } : {}),
          ...(aspectLayout.title.lineHeight ? { lineHeight: aspectLayout.title.lineHeight } : {}),
        }
      : undefined;

  const titleLines =
    effectiveTitleStyle && aspectLayout.title && titleTrimmed.length > 0
      ? breaker.breakParagraph(titleTrimmed, aspectLayout.title.bounds.width, effectiveTitleStyle, {
          cjkLatinGapEm: horizontalCfg.clreq.cjkLatinGapEm,
          kinsoku: horizontalCfg.clreq.kinsoku,
          punctuationSqueeze: horizontalCfg.clreq.punctuationSqueeze,
          firstLineIndentPx: 0,
          customFonts: input.customFonts,
        })
      : [];

  // Prepare raw paragraphs & strategy
  const rawParagraphs = splitIntoParagraphs(input.body);
  const strategy = input.paginationOverride ?? template.pagination.strategy;
  const seed = input.imagePoolSeed ?? 0;

  // Shared helpers for title, foreground images, and footer page numbers across layout modes
  const emitPageChrome = (
    commands: RenderCommand[],
    pageIndex: number,
    totalPages: number,
    emitBody: () => void,
    bodyRectForPattern?: Rect,
  ): void => {
    const activeImages = aspectLayout.foregroundImages.filter((img) =>
      matchesForegroundPageScope(img.pageScope, pageIndex, totalPages),
    );
    const emittedForegroundImageIds = new Set(activeImages.map((img) => img.id));

    if (template.paperPattern && bodyRectForPattern) {
      const pp = template.paperPattern;
      const region: Rect =
        aspectLayout.paperPatternRegion ??
        (pp.region === 'canvas'
          ? { x: 0, y: 0, width: preset.logical.width, height: preset.logical.height }
          : bodyRectForPattern);

      const clipOutRects =
        pp.avoidForegroundImages !== false
          ? computePatternClipOutRects(
              aspectLayout.foregroundImages,
              emittedForegroundImageIds,
              pageIndex,
              totalPages,
            )
          : [];

      const patternCmd: PaperPatternCommand = {
        type: 'paper-pattern',
        region,
        clipOutRects,
        pattern: pp.pattern,
      };
      commands.push(patternCmd);
    }

    const imageCommands: ImageDrawCommand[] = activeImages
      .map((img, idx) => ({
        type: 'image' as const,
        id: img.id,
        src: resolveForegroundImageSrc(img, seed + pageIndex * 31 + idx),
        rect: img.renderRect,
        fit: img.fit ?? 'contain',
        objectPosition: img.objectPosition ?? 'center',
        ...(img.borderRadius !== undefined ? { borderRadius: img.borderRadius } : {}),
        opacity: img.opacity ?? 1,
        zIndex: img.zIndex ?? 0,
      }))
      .sort((a, b) => a.zIndex - b.zIndex);

    for (const imgCmd of imageCommands) {
      if (imgCmd.zIndex < 100) commands.push(imgCmd);
    }

    // Page 0 title
    if (
      pageIndex === 0 &&
      template.titleStyle &&
      effectiveTitleStyle &&
      aspectLayout.title &&
      titleLines.length > 0
    ) {
      const titleLayout = aspectLayout.title;
      const ascentRatio = 0.82;
      let lineY = titleLayout.bounds.y + effectiveTitleStyle.fontSize * ascentRatio;
      for (const line of titleLines) {
        commands.push(
          ...buildAlignedRunsForLine(
            line,
            titleLayout.bounds.x,
            titleLayout.bounds.width,
            lineY,
            template.titleStyle.align,
            'title',
            effectiveTitleStyle.fill,
            effectiveTitleStyle.stroke,
          ),
        );
        lineY += effectiveTitleStyle.lineHeight;
      }
    }

    // Mode-specific body rendering commands (horizontal runs, grid lines + runs, etc.)
    emitBody();

    // High-zIndex foreground stamps/overlays (zIndex >= 100)
    for (const imgCmd of imageCommands) {
      if (imgCmd.zIndex >= 100) commands.push(imgCmd);
    }

    // Footer page number (0 or 1)
    if (template.pageNumber?.enabled) {
      const pn = template.pageNumber;
      const label = formatPageNumber(pageIndex, totalPages, pn.format, pn.numeral, pn.pattern);
      const pnLines = breaker.breakParagraph(label, preset.logical.width, pn.style, {
        cjkLatinGapEm: 0,
        kinsoku: false,
        punctuationSqueeze: false,
        firstLineIndentPx: 0,
        customFonts: input.customFonts,
      });
      const pnLine = pnLines[0];
      const footerY = preset.logical.height - pn.offsetY;
      const pad = aspectLayout.padding;
      const pnWidth = preset.logical.width - pad.left - pad.right;

      if (pnLine) {
        for (const run of pnLine.runs) {
          let x = pad.left + run.xOffset;
          if (pn.align === 'center') {
            x = pad.left + (pnWidth - pnLine.width) / 2 + run.xOffset;
          } else if (pn.align === 'right') {
            x = pad.left + pnWidth - pnLine.width + run.xOffset;
          }
          commands.push({
            type: 'text-run',
            text: run.text,
            x: Math.round(x * 1000) / 1000,
            y: Math.round((footerY + run.baselineOffsetPx) * 1000) / 1000,
            fontFamily: run.fontFamily,
            fontSize: run.fontSize,
            fontWeight: run.fontWeight,
            fontStyle: run.fontStyle,
            fill: pn.style.fill,
            ...(pn.style.stroke ? { stroke: pn.style.stroke } : {}),
            role: 'page-number',
          });
        }
      } else {
        const fontInfo = formatStyleFontForScript(pn.style, 'latin', input.customFonts);
        commands.push({
          type: 'text-run',
          text: label,
          x: pad.left,
          y: footerY,
          fontFamily: fontInfo.family,
          fontSize: pn.style.fontSize,
          fontWeight: pn.style.fontWeight,
          fontStyle: pn.style.fontStyle,
          fill: pn.style.fill,
          role: 'page-number',
        });
      }
    }
  };

  // Mode 2 (v0.0.4): Chinese Manuscript Grid Layouter (原稿用纸)
  if (template.bodyLayout.mode === 'grid') {
    const gridCfg = template.bodyLayout;
    const gridMeasurer: FontMeasurer =
      input.measurer ??
      (typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined'
        ? new CanvasFontMeasurer()
        : new MockFontMeasurer());

    const gridPages = layoutGridPages(rawParagraphs, {
      aspectLayout,
      gridCfg,
      bodyStyle: template.bodyStyle,
      strategy,
      measurer: gridMeasurer,
      customFonts: input.customFonts,
    });
    const totalPages = gridPages.length;

    const pages: PageRenderIR[] = gridPages.map((gridPage, pageIndex) => {
      const commands: RenderCommand[] = [{ type: 'background', spec: template.background }];
      commands.push(buildGridLinesCommand(gridPage, gridCfg));

      emitPageChrome(commands, pageIndex, totalPages, () => {
        commands.push(...buildGridTextCommands(gridPage, template.bodyStyle, input.customFonts));
      });

      return {
        pageIndex,
        totalPages,
        aspectRatio: ratio,
        logicalWidth: preset.logical.width,
        logicalHeight: preset.logical.height,
        commands,
      };
    });

    return {
      templateId: template.id,
      aspectRatio: ratio,
      pages,
    };
  }

  // Mode 3 (v0.0.5): Traditional/Chinese Vertical Poetry & Prose Layouter (vertical-rl)
  if (template.bodyLayout.mode === 'vertical') {
    const verticalCfg = template.bodyLayout;
    const verticalMeasurer: FontMeasurer =
      input.measurer ??
      (typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined'
        ? new CanvasFontMeasurer()
        : new MockFontMeasurer());

    const verticalPages = layoutVerticalPages(rawParagraphs, {
      aspectLayout,
      verticalCfg,
      bodyStyle: template.bodyStyle,
      strategy,
      measurer: verticalMeasurer,
      customFonts: input.customFonts,
    });
    const totalPages = verticalPages.length;

    const pages: PageRenderIR[] = verticalPages.map((verticalPage, pageIndex) => {
      const commands: RenderCommand[] = [{ type: 'background', spec: template.background }];

      emitPageChrome(
        commands,
        pageIndex,
        totalPages,
        () => {
          commands.push(
            ...buildVerticalTextCommands(verticalPage, template.bodyStyle, input.customFonts),
          );
        },
        verticalPage.geometry.bodyRect,
      );

      return {
        pageIndex,
        totalPages,
        aspectRatio: ratio,
        logicalWidth: preset.logical.width,
        logicalHeight: preset.logical.height,
        commands,
      };
    });

    return {
      templateId: template.id,
      aspectRatio: ratio,
      pages,
    };
  }

  // Mode 1: Horizontal Layouter with single-side obstacle wrapping & CLREQ
  const streams: PreparedParagraphStream[] = rawParagraphs.map((para) => ({
    stanzaIndex: para.stanzaIndex,
    cursor: breaker.prepareParagraph(para.text, template.bodyStyle, {
      cjkLatinGapEm: horizontalCfg.clreq.cjkLatinGapEm,
      kinsoku: horizontalCfg.clreq.kinsoku,
      punctuationSqueeze: horizontalCfg.clreq.punctuationSqueeze,
      firstLineIndentPx,
      customFonts: input.customFonts,
    }),
  }));

  // Exact 1× lineHeight for blank-line stanza gaps preserves lined-notebook phase alignment.
  const stanzaGap = Math.max(horizontalCfg.paragraphGap, template.bodyStyle.lineHeight);

  const builtPages = paginateVariableWidthParagraphs(streams, {
    strategy,
    lineHeight: template.bodyStyle.lineHeight,
    paragraphGap: horizontalCfg.paragraphGap,
    stanzaGap,
    minOrphanLines: template.pagination.minOrphanLines,
    minWidowLines: template.pagination.minWidowLines,
    getPageRect: (pageIndex) => getBodyRectForPage(aspectLayout, pageIndex),
    getLineSlot: (pageIndex, bodyRect, yTop, yBottom) => {
      const pageObstacles = aspectLayout.foregroundImages.filter((img) =>
        matchesForegroundPageScope(img.pageScope, pageIndex),
      );
      return computeHorizontalLineSlot(bodyRect, yTop, yBottom, pageObstacles, minSlotWidth);
    },
  });

  const totalPages = builtPages.length;

  const pages: PageRenderIR[] = builtPages.map((builtPage, pageIndex) => {
    const commands: RenderCommand[] = [{ type: 'background', spec: template.background }];

    emitPageChrome(
      commands,
      pageIndex,
      totalPages,
      () => {
        const bodyAscentPx = template.bodyStyle.fontSize * 0.82;
        const bodyTopLeading = Math.max(
          0,
          (template.bodyStyle.lineHeight - template.bodyStyle.fontSize) / 2,
        );
        for (const item of builtPage.items) {
          const baselineY = item.y + bodyTopLeading + bodyAscentPx;
          commands.push(
            ...buildAlignedRunsForLine(
              item.line,
              item.slotX,
              item.slotWidth,
              baselineY,
              horizontalCfg.align,
              'body',
              template.bodyStyle.fill,
              template.bodyStyle.stroke,
            ),
          );
        }
      },
      builtPage.bodyRect,
    );

    return {
      pageIndex,
      totalPages,
      aspectRatio: ratio,
      logicalWidth: preset.logical.width,
      logicalHeight: preset.logical.height,
      commands,
    };
  });

  return {
    templateId: template.id,
    aspectRatio: ratio,
    pages,
  };
}
