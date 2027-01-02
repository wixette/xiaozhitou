// SPDX-License-Identifier: Apache-2.0

import { formatStyleFontForScript } from '../fonts/registry.js';
import type { FontMeasurer, FontSpec } from '../measurer/types.js';
import type { TextRenderStyle } from '../schema/template.js';
import { type TextScript, type TextToken, tokenizeText } from '../tokenizer/segmenter.js';
import { applyPunctuationSqueeze } from './clreq.js';
import type {
  HorizontalBreakOptions,
  HorizontalLineBreaker,
  LaidOutLine,
  LaidOutRun,
  ParagraphLineCursor,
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

interface PreparedMeasurerParagraph {
  readonly tokens: readonly TextToken[];
  readonly widths: readonly number[];
  readonly style: TextRenderStyle;
  readonly cjkFontInfo: { readonly family: string; readonly baselineOffsetPx: number };
  readonly latinFontInfo: { readonly family: string; readonly baselineOffsetPx: number };
  readonly cjkLatinGap: number;
  readonly options: HorizontalBreakOptions;
  readonly measureChar: (token: TextToken, char: string) => number;
}

class MeasurerParagraphCursor implements ParagraphLineCursor {
  constructor(
    private readonly prepared: PreparedMeasurerParagraph,
    private tokenIndex: number,
    private charOffset: number,
    private isFirstLine: boolean,
  ) {}

  clone(): ParagraphLineCursor {
    return new MeasurerParagraphCursor(
      this.prepared,
      this.tokenIndex,
      this.charOffset,
      this.isFirstLine,
    );
  }

  isDone(): boolean {
    const { tokens } = this.prepared;
    let idx = this.tokenIndex;
    while (idx < tokens.length && this.charOffset === 0 && tokens[idx]?.kind === 'whitespace') {
      idx += 1;
    }
    return idx >= tokens.length;
  }

  nextLine(maxWidth: number): LaidOutLine | null {
    const { tokens, widths, style, cjkFontInfo, latinFontInfo, cjkLatinGap, options, measureChar } =
      this.prepared;
    const safeMaxWidth = Math.max(style.fontSize, maxWidth);

    // Skip leading whitespace on a fresh line
    while (
      this.tokenIndex < tokens.length &&
      this.charOffset === 0 &&
      tokens[this.tokenIndex]?.kind === 'whitespace'
    ) {
      this.tokenIndex += 1;
    }

    if (this.tokenIndex >= tokens.length) return null;

    const fontInfoFor = (script: TextScript) => (script === 'cjk' ? cjkFontInfo : latinFontInfo);
    const current: PlacedToken[] = [];
    let cursorX = this.isFirstLine ? options.firstLineIndentPx : 0;
    this.isFirstLine = false;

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

    while (this.tokenIndex < tokens.length) {
      const token = tokens[this.tokenIndex] as TextToken;

      // Resume splitting an oversized token across lines
      if (this.charOffset > 0) {
        const chars = [...token.text];
        while (this.charOffset < chars.length) {
          const ch = chars[this.charOffset] as string;
          const sub: TextToken = { kind: token.kind, script: token.script, text: ch };
          const w = measureChar(token, ch);
          if (current.length > 0 && cursorX + w > safeMaxWidth + 0.001) {
            break;
          }
          pushToken(sub, w);
          this.charOffset += 1;
        }
        if (this.charOffset >= chars.length) {
          this.charOffset = 0;
          this.tokenIndex += 1;
          continue;
        }
        break;
      }

      const tokenWidth = widths[this.tokenIndex] as number;
      const prevToken = current[current.length - 1]?.token;
      const gap = needsCjkLatinGap(prevToken, token) ? cjkLatinGap : 0;
      const projectedEnd = cursorX + gap + tokenWidth;

      if (projectedEnd <= safeMaxWidth + 0.001) {
        // Line-end prohibited opening punctuation: wrap early if next token cannot fit with it
        if (
          options.kinsoku &&
          token.kind === 'cjk-punct-open' &&
          this.tokenIndex + 1 < tokens.length
        ) {
          const nextWidth = widths[this.tokenIndex + 1] as number;
          if (current.length > 0 && projectedEnd + nextWidth > safeMaxWidth + 0.001) {
            break;
          }
        }
        pushToken(token, tokenWidth);
        this.tokenIndex += 1;
        continue;
      }

      // Line-start prohibited closing/connect punctuation: allow mild hanging squeeze on current line
      if (
        options.kinsoku &&
        (token.kind === 'cjk-punct-close' || token.kind === 'cjk-punct-connect') &&
        current.length > 0 &&
        projectedEnd <= safeMaxWidth + style.fontSize * 0.65
      ) {
        pushToken(token, tokenWidth);
        this.tokenIndex += 1;
        break;
      }

      if (current.length > 0) {
        break;
      }

      // Oversized single token wider than safeMaxWidth: split character-by-character
      const chars = [...token.text];
      if (chars.length > 1) {
        this.charOffset = 0;
        while (this.charOffset < chars.length) {
          const ch = chars[this.charOffset] as string;
          const sub: TextToken = { kind: token.kind, script: token.script, text: ch };
          const w = measureChar(token, ch);
          if (current.length > 0 && cursorX + w > safeMaxWidth + 0.001) {
            break;
          }
          pushToken(sub, w);
          this.charOffset += 1;
        }
        if (this.charOffset >= chars.length) {
          this.charOffset = 0;
          this.tokenIndex += 1;
        }
        break;
      }

      pushToken(token, tokenWidth);
      this.tokenIndex += 1;
      break;
    }

    // Trim trailing whitespace on broken lines
    while (current.length > 0 && current[current.length - 1]?.token.kind === 'whitespace') {
      current.pop();
    }

    if (current.length === 0) return null;

    const last = current[current.length - 1] as PlacedToken;
    const width = Math.round((last.xOffset + last.width) * 1000) / 1000;
    const line: LaidOutLine = {
      runs: mergePlacedTokensToRuns(current, style),
      width,
      isParagraphEnd: this.isDone(),
    };

    return applyPunctuationSqueeze(line, Boolean(options.punctuationSqueeze));
  }
}

/**
 * Deterministic horizontal line breaker powered by FontMeasurer + native Intl.Segmenter tokens.
 * Supports fixed-width and variable-width cursor breaking, mixed CJK/Latin fonts, CJK-Latin gap,
 * kinsoku line-start/end guards, and CLREQ consecutive punctuation squeeze.
 */
export class MeasurerHorizontalBreaker implements HorizontalLineBreaker {
  constructor(private readonly measurer: FontMeasurer) {}

  prepareParagraph(
    text: string,
    style: TextRenderStyle,
    options: HorizontalBreakOptions,
  ): ParagraphLineCursor {
    const tokens = tokenizeText(text).filter((t) => t.kind !== 'newline');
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
    const measureRaw = (script: TextScript, str: string): number => {
      const spec = script === 'cjk' ? cjkSpec : latinSpec;
      const base = this.measurer.measure(str, spec).width;
      const extra = letterSpacing > 0 ? Math.max(0, [...str].length) * letterSpacing : 0;
      return base + extra;
    };

    const widths = tokens.map((t) => measureRaw(t.script, t.text));

    return new MeasurerParagraphCursor(
      {
        tokens,
        widths,
        style,
        cjkFontInfo,
        latinFontInfo,
        cjkLatinGap: options.cjkLatinGapEm * style.fontSize,
        options,
        measureChar: (token, ch) => measureRaw(token.script, ch),
      },
      0,
      0,
      true,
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
