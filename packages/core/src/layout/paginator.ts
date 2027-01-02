// SPDX-License-Identifier: Apache-2.0

import { formatStyleFontForScript } from '../fonts/registry.js';
import type {
  DocumentRenderIR,
  PageRenderIR,
  PaperPatternCommand,
  RenderCommand,
  TextRunCommand,
} from '../ir/render.js';
import { MockFontMeasurer } from '../measurer/mock.js';
import { getCanvasPreset } from '../presets/canvas.js';
import type {
  AspectRatioLayoutSpec,
  ForegroundImageSpec,
  Padding,
  PageNumberSpec,
  PaginationStrategy,
  Rect,
} from '../schema/template.js';
import { validateTemplateSchema } from '../schema/validator.js';
import { splitIntoParagraphs } from '../tokenizer/segmenter.js';
import { MeasurerHorizontalBreaker } from './measurer-breaker.js';
import { canUsePretextInRuntime, PretextHorizontalBreaker } from './pretext-breaker.js';
import type {
  HorizontalLineBreaker,
  LaidOutLine,
  LaidOutParagraph,
  LayoutDocumentInput,
} from './types.js';

interface PageBodyItem {
  readonly line: LaidOutLine;
  readonly y: number;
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

function toChineseNumeral(num: number): string {
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const n = Math.max(1, Math.floor(num));
  if (n < 10) return digits[n] as string;
  if (n < 20) return `十${n % 10 === 0 ? '' : (digits[n % 10] as string)}`;
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const ones = n % 10;
    return `${digits[tens] as string}十${ones === 0 ? '' : (digits[ones] as string)}`;
  }
  return String(n);
}

export function formatPageNumber(
  pageIndex: number,
  totalPages: number,
  format: PageNumberSpec['format'],
): string {
  const current = pageIndex + 1;
  switch (format) {
    case 'current':
      return String(current);
    case 'current-total':
      return `${current} / ${totalPages}`;
    case 'roman':
      return toRoman(current);
    case 'chinese':
      return toChineseNumeral(current);
  }
}

function normalizeMargin(margin: number | Padding | undefined): Padding {
  if (typeof margin === 'number') {
    return { top: margin, right: margin, bottom: margin, left: margin };
  }
  if (margin) return margin;
  return { top: 12, right: 12, bottom: 12, left: 12 };
}

function matchesPageScope(
  scope: ForegroundImageSpec['pageScope'],
  pageIndex: number,
  totalPages: number,
): boolean {
  switch (scope) {
    case 'all':
      return true;
    case 'first':
      return pageIndex === 0;
    case 'last':
      return pageIndex === totalPages - 1;
    case 'middle':
      return pageIndex > 0 && pageIndex < totalPages - 1;
  }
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
    if (!matchesPageScope(img.pageScope, pageIndex, totalPages)) continue;
    const m = normalizeMargin(img.margin);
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
 * Forward deterministic paginator implementing 'greedy', 'paragraph', and 'stanza' strategies
 * (ADR-006: strictly single-pass forward progression, zero global backtracking).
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
        // Guaranteed forward progress even if page height < 1 lineHeight
        state.page.items.push({ line: lines[idx] as LaidOutLine, y: state.cursorY });
        state.cursorY += options.lineHeight;
        idx += 1;
        gap = 0;
        continue;
      }

      const remainingLines = lines.length - idx;

      // Orphan guard: avoid leaving fewer than minOrphanLines of a new paragraph at page bottom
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

      // Widow guard: avoid stranding fewer than minWidowLines at the top of the next page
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
        state.page.items.push({ line: lines[idx + k] as LaidOutLine, y: state.cursorY });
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

  // Strategy: 'stanza' — keep paragraphs sharing the same stanzaIndex together on one page when possible.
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

function buildAlignedRunsForLine(
  line: LaidOutLine,
  rectX: number,
  rectWidth: number,
  baselineY: number,
  align: 'left' | 'center' | 'right' | 'justify',
  role: 'title' | 'body',
  fill: string,
  stroke: TextRunCommand['stroke'],
): TextRunCommand[] {
  let startX = rectX;
  if (align === 'center') {
    startX = rectX + Math.max(0, (rectWidth - line.width) / 2);
  } else if (align === 'right') {
    startX = rectX + Math.max(0, rectWidth - line.width);
  }

  // Mild inter-run spacing distribution for horizontal justify on non-final lines
  const slack =
    align === 'justify' && !line.isParagraphEnd && line.runs.length > 1 && line.width < rectWidth
      ? Math.min(rectWidth - line.width, rectWidth * 0.15)
      : 0;
  const extraPerGap = slack > 0 ? slack / (line.runs.length - 1) : 0;

  return line.runs.map((run, idx) => ({
    type: 'text-run',
    text: run.text,
    x: Math.round((startX + run.xOffset + extraPerGap * idx) * 1000) / 1000,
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
 * End-to-end horizontal layout pipeline: validates template, breaks title & body paragraphs,
 * paginates deterministically, and emits complete PageRenderIR[] for Canvas 2D rendering.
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
          firstLineIndentPx: 0,
          customFonts: input.customFonts,
        })
      : [];

  // Layout body paragraphs
  const rawParagraphs = splitIntoParagraphs(input.body);
  const laidOutParagraphs: LaidOutParagraph[] = rawParagraphs.map((para) => ({
    stanzaIndex: para.stanzaIndex,
    lines: breaker.breakParagraph(para.text, aspectLayout.bodyBounds.width, template.bodyStyle, {
      cjkLatinGapEm: horizontalCfg.clreq.cjkLatinGapEm,
      kinsoku: horizontalCfg.clreq.kinsoku,
      firstLineIndentPx,
      customFonts: input.customFonts,
    }),
  }));

  const strategy = input.paginationOverride ?? template.pagination.strategy;
  // Use exact 1× lineHeight for blank-line stanza gaps so lined-notebook baselines stay phase-locked
  // with ruled-horizontal paper patterns across all paragraphs and pages (zero cumulative drift).
  const stanzaGap = Math.max(horizontalCfg.paragraphGap, template.bodyStyle.lineHeight);
  const builtPages = paginateParagraphs(laidOutParagraphs, {
    strategy,
    lineHeight: template.bodyStyle.lineHeight,
    paragraphGap: horizontalCfg.paragraphGap,
    stanzaGap,
    minOrphanLines: template.pagination.minOrphanLines,
    minWidowLines: template.pagination.minWidowLines,
    getPageRect: (pageIndex) => getBodyRectForPage(aspectLayout, pageIndex),
  });

  const totalPages = builtPages.length;

  const pages: PageRenderIR[] = builtPages.map((builtPage, pageIndex) => {
    const commands: RenderCommand[] = [{ type: 'background', spec: template.background }];
    // Foreground image rendering & single-side wrapping are wired in v0.0.3; only emitted images
    // may punch clip-out rects into paper patterns (prevents phantom holes on unrendered images).
    const emittedForegroundImageIds = new Set<string>();

    // Resolve top-level paperPattern layer (with optional per-ratio paperPatternRegion override)
    if (template.paperPattern) {
      const pp = template.paperPattern;
      const region: Rect =
        aspectLayout.paperPatternRegion ??
        (pp.region === 'canvas'
          ? { x: 0, y: 0, width: preset.logical.width, height: preset.logical.height }
          : builtPage.bodyRect);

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

    // Body lines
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
          builtPage.bodyRect.x,
          builtPage.bodyRect.width,
          baselineY,
          horizontalCfg.align,
          'body',
          template.bodyStyle.fill,
          template.bodyStyle.stroke,
        ),
      );
    }

    // Footer page number (0 or 1)
    if (template.pageNumber?.enabled) {
      const pn = template.pageNumber;
      const label = formatPageNumber(pageIndex, totalPages, pn.format);
      const pnLines = breaker.breakParagraph(label, preset.logical.width, pn.style, {
        cjkLatinGapEm: 0,
        kinsoku: false,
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
