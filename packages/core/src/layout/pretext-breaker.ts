// SPDX-License-Identifier: Apache-2.0

import {
  layoutNextRichInlineLineRange,
  materializeRichInlineLineRange,
  prepareRichInline,
  type RichInlineBox,
  type RichInlineCursor,
  type RichInlineItem,
} from '@chenglou/pretext/rich-inline';
import { formatStyleFontForScript } from '../fonts/registry.js';
import type { TextRenderStyle } from '../schema/template.js';
import { splitIntoScriptRuns, type TextScript } from '../tokenizer/segmenter.js';
import type {
  HorizontalBreakOptions,
  HorizontalLineBreaker,
  LaidOutLine,
  LaidOutRun,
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

/**
 * Browser horizontal line breaker backed by @chenglou/pretext/rich-inline.
 * Performs pure-arithmetic mixed CJK/Latin wrapping using Canvas 2D measureText as ground truth.
 */
export class PretextHorizontalBreaker implements HorizontalLineBreaker {
  breakParagraph(
    text: string,
    maxWidth: number,
    style: TextRenderStyle,
    options: HorizontalBreakOptions,
  ): LaidOutLine[] {
    const safeMaxWidth = Math.max(style.fontSize, maxWidth);
    const scriptRuns = splitIntoScriptRuns(text);
    if (scriptRuns.length === 0) return [];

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
    const rawLines: Array<{ runs: LaidOutRun[]; width: number }> = [];
    let cursor: RichInlineCursor | undefined;
    let safety = 0;

    while (safety < 10_000) {
      safety += 1;
      const range = layoutNextRichInlineLineRange(prepared, safeMaxWidth, cursor);
      if (!range) break;

      const materialized = materializeRichInlineLineRange(prepared, range);
      const runs: LaidOutRun[] = [];
      let x = 0;

      for (const fragment of materialized.fragments) {
        x += fragment.gapBefore;
        const meta = metas[fragment.itemIndex];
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
            fontSize: style.fontSize,
            fontWeight: style.fontWeight,
            fontStyle: style.fontStyle,
            xOffset: Math.round(x * 1000) / 1000,
            width: Math.round(fragment.occupiedWidth * 1000) / 1000,
            baselineOffsetPx: meta.baselineOffsetPx ?? 0,
          });
        }
        x += fragment.occupiedWidth;
      }

      rawLines.push({
        runs,
        width: Math.round(materialized.width * 1000) / 1000,
      });

      // Guard against non-advancing cursor
      if (
        cursor &&
        range.end.itemIndex === cursor.itemIndex &&
        range.end.segmentIndex === cursor.segmentIndex &&
        range.end.graphemeIndex === cursor.graphemeIndex
      ) {
        break;
      }
      cursor = range.end;
    }

    return rawLines.map((line, index) => ({
      runs: line.runs,
      width: line.width,
      isParagraphEnd: index === rawLines.length - 1,
    }));
  }
}
