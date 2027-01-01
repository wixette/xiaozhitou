// SPDX-License-Identifier: Apache-2.0

import { formatStyleFontForScript } from '../fonts/registry.js';
import type { FontMeasurer, FontSpec } from '../measurer/types.js';
import type { TextRenderStyle } from '../schema/template.js';
import { type TextScript, type TextToken, tokenizeText } from '../tokenizer/segmenter.js';
import type {
  HorizontalBreakOptions,
  HorizontalLineBreaker,
  LaidOutLine,
  LaidOutRun,
} from './types.js';

interface PlacedToken {
  readonly token: TextToken;
  readonly fontFamily: string;
  readonly baselineOffsetPx: number;
  readonly xOffset: number;
  readonly width: number;
}

function needsCjkLatinGap(prev: TextToken | undefined, next: TextToken): boolean {
  if (!prev) return false;
  if (prev.kind === 'cjk-char' && next.kind === 'latin-word') return true;
  if (prev.kind === 'latin-word' && next.kind === 'cjk-char') return true;
  return false;
}

function mergePlacedTokensToRuns(
  placed: readonly PlacedToken[],
  style: TextRenderStyle,
): LaidOutRun[] {
  const runs: LaidOutRun[] = [];
  for (const item of placed) {
    const prev = runs[runs.length - 1];
    const contiguous =
      prev &&
      prev.script === item.token.script &&
      prev.fontFamily === item.fontFamily &&
      Math.abs(prev.xOffset + prev.width - item.xOffset) < 0.05;

    if (contiguous) {
      runs[runs.length - 1] = {
        ...prev,
        text: prev.text + item.token.text,
        width: Math.round((prev.width + item.width) * 1000) / 1000,
      };
    } else {
      runs.push({
        text: item.token.text,
        script: item.token.script,
        fontFamily: item.fontFamily,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        fontStyle: style.fontStyle,
        xOffset: Math.round(item.xOffset * 1000) / 1000,
        width: Math.round(item.width * 1000) / 1000,
        baselineOffsetPx: item.baselineOffsetPx,
      });
    }
  }
  return runs;
}

/**
 * Deterministic horizontal line breaker powered by FontMeasurer + native Intl.Segmenter tokens.
 * Supports mixed CJK/Latin fonts, CJK-Latin autospace gap, and basic kinsoku line-start/end guards.
 */
export class MeasurerHorizontalBreaker implements HorizontalLineBreaker {
  constructor(private readonly measurer: FontMeasurer) {}

  breakParagraph(
    text: string,
    maxWidth: number,
    style: TextRenderStyle,
    options: HorizontalBreakOptions,
  ): LaidOutLine[] {
    const safeMaxWidth = Math.max(style.fontSize, maxWidth);
    const tokens = tokenizeText(text).filter((t) => t.kind !== 'newline');
    if (tokens.length === 0) return [];

    const cjkFontInfo = formatStyleFontForScript(style, 'cjk', options.customFonts);
    const latinFontInfo = formatStyleFontForScript(style, 'latin', options.customFonts);

    const cjkSpec: FontSpec = {
      family: cjkFontInfo.family,
      size: style.fontSize,
      weight: style.fontWeight,
      style: style.fontStyle,
    };
    const latinSpec: FontSpec = {
      family: latinFontInfo.family,
      size: style.fontSize,
      weight: style.fontWeight,
      style: style.fontStyle,
    };

    const letterSpacing = style.letterSpacing ?? 0;
    const cjkLatinGap = options.cjkLatinGapEm * style.fontSize;

    const measureToken = (token: TextToken): number => {
      const spec = token.script === 'cjk' ? cjkSpec : latinSpec;
      const base = this.measurer.measure(token.text, spec).width;
      const extra = letterSpacing > 0 ? Math.max(0, [...token.text].length) * letterSpacing : 0;
      return base + extra;
    };

    const fontInfoFor = (script: TextScript) => (script === 'cjk' ? cjkFontInfo : latinFontInfo);

    const lines: LaidOutLine[] = [];
    let current: PlacedToken[] = [];
    let cursorX = options.firstLineIndentPx;

    const flushLine = (isParagraphEnd: boolean) => {
      // Trim trailing whitespace from broken lines
      while (current.length > 0 && current[current.length - 1]?.token.kind === 'whitespace') {
        current.pop();
      }
      if (current.length === 0) {
        cursorX = 0;
        return;
      }
      const last = current[current.length - 1] as PlacedToken;
      const width = Math.round((last.xOffset + last.width) * 1000) / 1000;
      lines.push({
        runs: mergePlacedTokensToRuns(current, style),
        width,
        isParagraphEnd,
      });
      current = [];
      cursorX = 0;
    };

    const pushToken = (token: TextToken, width: number) => {
      const prev = current[current.length - 1]?.token;
      const gap = needsCjkLatinGap(prev, token) ? cjkLatinGap : 0;
      const info = fontInfoFor(token.script);
      const xOffset = cursorX + gap;
      current.push({
        token,
        fontFamily: info.family,
        baselineOffsetPx: info.baselineOffsetPx,
        xOffset,
        width,
      });
      cursorX = xOffset + width;
    };

    let idx = 0;
    while (idx < tokens.length) {
      const token = tokens[idx] as TextToken;

      // Skip leading whitespace at the start of a wrapped line
      if (current.length === 0 && token.kind === 'whitespace') {
        idx += 1;
        continue;
      }

      const tokenWidth = measureToken(token);
      const prevToken = current[current.length - 1]?.token;
      const gap = needsCjkLatinGap(prevToken, token) ? cjkLatinGap : 0;
      const projectedEnd = cursorX + gap + tokenWidth;

      if (projectedEnd <= safeMaxWidth + 0.001) {
        // Line-end prohibited opening punctuation: if next token won't fit either, wrap early
        if (options.kinsoku && token.kind === 'cjk-punct-open' && idx + 1 < tokens.length) {
          const nextToken = tokens[idx + 1] as TextToken;
          const nextWidth = measureToken(nextToken);
          if (current.length > 0 && projectedEnd + nextWidth > safeMaxWidth + 0.001) {
            flushLine(false);
            continue;
          }
        }
        pushToken(token, tokenWidth);
        idx += 1;
        continue;
      }

      // Line-start prohibited closing punctuation: allow mild hanging squeeze on current line
      if (
        options.kinsoku &&
        token.kind === 'cjk-punct-close' &&
        current.length > 0 &&
        projectedEnd <= safeMaxWidth + style.fontSize * 0.65
      ) {
        pushToken(token, tokenWidth);
        flushLine(false);
        idx += 1;
        continue;
      }

      // If current line already has tokens, flush and retry this token on next line
      if (current.length > 0) {
        flushLine(false);
        continue;
      }

      // Oversized single token (e.g., long URL/English word wider than maxWidth): split by char
      const chars = [...token.text];
      if (chars.length > 1) {
        for (const ch of chars) {
          const sub: TextToken = { kind: token.kind, script: token.script, text: ch };
          const w = measureToken(sub);
          if (current.length > 0 && cursorX + w > safeMaxWidth + 0.001) {
            flushLine(false);
          }
          pushToken(sub, w);
        }
      } else {
        pushToken(token, tokenWidth);
      }
      idx += 1;
    }

    flushLine(true);
    return lines;
  }
}
