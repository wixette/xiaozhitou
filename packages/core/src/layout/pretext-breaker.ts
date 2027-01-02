// SPDX-License-Identifier: Apache-2.0

import {
  layoutNextRichInlineLineRange,
  materializeRichInlineLineRange,
  type PreparedRichInline,
  prepareRichInline,
  type RichInlineBox,
  type RichInlineCursor,
  type RichInlineItem,
} from '@chenglou/pretext/rich-inline';
import { formatStyleFontForScript } from '../fonts/registry.js';
import type { TextRenderStyle } from '../schema/template.js';
import { splitIntoScriptRuns, type TextScript } from '../tokenizer/segmenter.js';
import { applyPunctuationSqueeze } from './clreq.js';
import type {
  HorizontalBreakOptions,
  HorizontalLineBreaker,
  LaidOutLine,
  LaidOutRun,
  ParagraphLineCursor,
} from './types.js';

interface ItemMeta {
  readonly kind: 'text' | 'box';
  readonly script?: TextScript;
  readonly fontFamily?: string;
  readonly baselineOffsetPx?: number;
}

export function canUsePretextInRuntime(): boolean {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const c = new OffscreenCanvas(1, 1);
      return c.getContext('2d') !== null;
    } catch {
      return false;
    }
  }
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    try {
      const c = document.createElement('canvas');
      return c.getContext('2d') !== null;
    } catch {
      return false;
    }
  }
  return false;
}

function endsWithWordChar(text: string): boolean {
  return /[A-Za-z0-9\u4E00-\u9FFF]$/.test(text);
}

function startsWithWordChar(text: string): boolean {
  return /^[A-Za-z0-9\u4E00-\u9FFF]/.test(text);
}

class PretextParagraphCursor implements ParagraphLineCursor {
  constructor(
    private readonly prepared: PreparedRichInline | null,
    private readonly metas: readonly ItemMeta[],
    private readonly style: TextRenderStyle,
    private readonly punctuationSqueeze: boolean,
    private cursor: RichInlineCursor | undefined,
    private exhausted: boolean,
  ) {}

  clone(): ParagraphLineCursor {
    return new PretextParagraphCursor(
      this.prepared,
      this.metas,
      this.style,
      this.punctuationSqueeze,
      this.cursor ? { ...this.cursor } : undefined,
      this.exhausted,
    );
  }

  isDone(): boolean {
    if (this.exhausted || !this.prepared) return true;
    const probe = layoutNextRichInlineLineRange(
      this.prepared,
      Number.MAX_SAFE_INTEGER,
      this.cursor,
    );
    if (!probe) {
      this.exhausted = true;
      return true;
    }
    return false;
  }

  nextLine(maxWidth: number): LaidOutLine | null {
    if (this.exhausted || !this.prepared) return null;

    const safeMaxWidth = Math.max(this.style.fontSize, maxWidth);
    const range = layoutNextRichInlineLineRange(this.prepared, safeMaxWidth, this.cursor);
    if (!range) {
      this.exhausted = true;
      return null;
    }

    // Guard against non-advancing cursor
    if (
      this.cursor &&
      range.end.itemIndex === this.cursor.itemIndex &&
      range.end.segmentIndex === this.cursor.segmentIndex &&
      range.end.graphemeIndex === this.cursor.graphemeIndex
    ) {
      this.exhausted = true;
      return null;
    }

    const materialized = materializeRichInlineLineRange(this.prepared, range);
    this.cursor = range.end;

    const runs: LaidOutRun[] = [];
    let x = 0;

    for (const fragment of materialized.fragments) {
      x += fragment.gapBefore;
      const meta = this.metas[fragment.itemIndex];
      if (
        meta &&
        meta.kind === 'text' &&
        fragment.text.length > 0 &&
        meta.script &&
        meta.fontFamily
      ) {
        runs.push({
          text: fragment.text,
          script: meta.script,
          fontFamily: meta.fontFamily,
          fontSize: this.style.fontSize,
          fontWeight: this.style.fontWeight,
          fontStyle: this.style.fontStyle,
          xOffset: Math.round(x * 1000) / 1000,
          width: Math.round(fragment.occupiedWidth * 1000) / 1000,
          baselineOffsetPx: meta.baselineOffsetPx ?? 0,
        });
      }
      x += fragment.occupiedWidth;
    }

    const hasMore =
      layoutNextRichInlineLineRange(this.prepared, Number.MAX_SAFE_INTEGER, this.cursor) !== null;
    if (!hasMore) {
      this.exhausted = true;
    }

    const line: LaidOutLine = {
      runs,
      width: Math.round(materialized.width * 1000) / 1000,
      isParagraphEnd: !hasMore,
    };

    return applyPunctuationSqueeze(line, this.punctuationSqueeze);
  }
}

/**
 * Browser horizontal line breaker backed by @chenglou/pretext/rich-inline.
 * Performs pure-arithmetic fixed-width and variable-width mixed CJK/Latin wrapping
 * using Canvas 2D measureText as ground truth.
 */
export class PretextHorizontalBreaker implements HorizontalLineBreaker {
  prepareParagraph(
    text: string,
    style: TextRenderStyle,
    options: HorizontalBreakOptions,
  ): ParagraphLineCursor {
    const scriptRuns = splitIntoScriptRuns(text);
    if (scriptRuns.length === 0) {
      return new PretextParagraphCursor(
        null,
        [],
        style,
        Boolean(options.punctuationSqueeze),
        undefined,
        true,
      );
    }

    const cjkFont = formatStyleFontForScript(style, 'cjk', options.customFonts);
    const latinFont = formatStyleFontForScript(style, 'latin', options.customFonts);
    const cjkLatinGapPx = options.cjkLatinGapEm * style.fontSize;

    const items: Array<RichInlineItem | RichInlineBox> = [];
    const metas: ItemMeta[] = [];

    if (options.firstLineIndentPx > 0) {
      items.push({ width: options.firstLineIndentPx });
      metas.push({ kind: 'box' });
    }

    for (let i = 0; i < scriptRuns.length; i += 1) {
      const run = scriptRuns[i] as (typeof scriptRuns)[number];
      const prevRun = i > 0 ? scriptRuns[i - 1] : undefined;

      if (
        prevRun &&
        prevRun.script !== run.script &&
        cjkLatinGapPx > 0 &&
        endsWithWordChar(prevRun.text) &&
        startsWithWordChar(run.text)
      ) {
        items.push({ width: cjkLatinGapPx });
        metas.push({ kind: 'box' });
      }

      const fontInfo = run.script === 'cjk' ? cjkFont : latinFont;
      items.push({
        text: run.text,
        font: fontInfo.cssFont,
        ...(style.letterSpacing ? { letterSpacing: style.letterSpacing } : {}),
      });
      metas.push({
        kind: 'text',
        script: run.script,
        fontFamily: fontInfo.family,
        baselineOffsetPx: fontInfo.baselineOffsetPx,
      });
    }

    const prepared = prepareRichInline(items);
    return new PretextParagraphCursor(
      prepared,
      metas,
      style,
      Boolean(options.punctuationSqueeze),
      undefined,
      false,
    );
  }

  breakParagraph(
    text: string,
    maxWidth: number,
    style: TextRenderStyle,
    options: HorizontalBreakOptions,
  ): LaidOutLine[] {
    const cursor = this.prepareParagraph(text, style, options);
    const lines: LaidOutLine[] = [];
    let safety = 0;
    while (safety < 10_000) {
      safety += 1;
      const line = cursor.nextLine(maxWidth);
      if (!line) break;
      lines.push(line);
    }
    return lines;
  }
}
