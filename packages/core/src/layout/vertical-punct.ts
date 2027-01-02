// SPDX-License-Identifier: Apache-2.0

import type { VerticalPunctuationStyle } from '../schema/template.js';

export interface VerticalPunctEntry {
  /** Unicode Vertical Presentation Form (U+FE10-FE4F) when supported by font */
  readonly verticalForm: string;
  /** Whether the horizontal glyph should rotate 90° clockwise when verticalForm is unavailable */
  readonly rotateOnFallback: boolean;
  /** Optical offset (em) for 'traditional-center' when using verticalForm */
  readonly traditionalOffset?: { readonly dxEm: number; readonly dyEm: number };
  /** Optical offset (em) for 'traditional-center' when falling back to horizontal glyph */
  readonly traditionalFallbackOffset?: { readonly dxEm: number; readonly dyEm: number };
  /** Whether 'mainland' style prefers shifted horizontal glyph (e.g., upper-right ，。、) */
  readonly mainlandUsesHorizontal?: boolean;
  /** Optical offset (em) for 'mainland' style */
  readonly mainlandOffset?: { readonly dxEm: number; readonly dyEm: number };
}

export interface ResolvedVerticalPunctuation {
  /** One or two vertical glyph strings (e.g., —— -> ['︱', '︱']) */
  readonly glyphs: readonly string[];
  /** Whether to draw rotated 90° clockwise (fallback when font lacks vertical presentation forms) */
  readonly rotate90: boolean;
  readonly dxEm: number;
  readonly dyEm: number;
}

/**
 * Comprehensive ~36-entry vertical punctuation mapping table for Canvas 2D vertical-rl typesetting
 * (Canvas 2D does not apply OpenType `vert` GSUB features automatically).
 */
export const VERTICAL_PUNCTUATION_TABLE: Readonly<Record<string, VerticalPunctEntry>> = {
  // Corner & book title brackets / quotes
  '「': { verticalForm: '﹁', rotateOnFallback: true },
  '」': { verticalForm: '﹂', rotateOnFallback: true },
  '『': { verticalForm: '﹃', rotateOnFallback: true },
  '』': { verticalForm: '﹄', rotateOnFallback: true },
  '《': { verticalForm: '︽', rotateOnFallback: true },
  '》': { verticalForm: '︾', rotateOnFallback: true },
  '〈': { verticalForm: '︿', rotateOnFallback: true },
  '〉': { verticalForm: '﹀', rotateOnFallback: true },
  '（': { verticalForm: '︵', rotateOnFallback: true },
  '）': { verticalForm: '︶', rotateOnFallback: true },
  '(': { verticalForm: '︵', rotateOnFallback: true },
  ')': { verticalForm: '︶', rotateOnFallback: true },
  '【': { verticalForm: '︻', rotateOnFallback: true },
  '】': { verticalForm: '︼', rotateOnFallback: true },
  '〔': { verticalForm: '︹', rotateOnFallback: true },
  '〕': { verticalForm: '︺', rotateOnFallback: true },
  '〖': { verticalForm: '︗', rotateOnFallback: true },
  '〗': { verticalForm: '︘', rotateOnFallback: true },
  '｛': { verticalForm: '︷', rotateOnFallback: true },
  '｝': { verticalForm: '︸', rotateOnFallback: true },
  '［': { verticalForm: '﹇', rotateOnFallback: true },
  '］': { verticalForm: '﹈', rotateOnFallback: true },
  '“': { verticalForm: '﹁', rotateOnFallback: true },
  '”': { verticalForm: '﹂', rotateOnFallback: true },
  '‘': { verticalForm: '﹃', rotateOnFallback: true },
  '’': { verticalForm: '﹄', rotateOnFallback: true },

  // Dashes, ellipses, wavy marks
  '—': { verticalForm: '︱', rotateOnFallback: true },
  '——': { verticalForm: '︱︱', rotateOnFallback: true },
  '──': { verticalForm: '︱︱', rotateOnFallback: true },
  '…': { verticalForm: '︙', rotateOnFallback: true },
  '……': { verticalForm: '︙︙', rotateOnFallback: true },
  '～': { verticalForm: '︴', rotateOnFallback: true },
  '~': { verticalForm: '︴', rotateOnFallback: true },

  // Pause & clause marks with regional positioning (Taiwan/HK centered vs Mainland upper-right)
  '，': {
    verticalForm: '︐',
    rotateOnFallback: false,
    traditionalOffset: { dxEm: 0, dyEm: 0 },
    traditionalFallbackOffset: { dxEm: 0.24, dyEm: -0.22 },
    mainlandUsesHorizontal: true,
    mainlandOffset: { dxEm: 0.44, dyEm: -0.4 },
  },
  '。': {
    verticalForm: '︒',
    rotateOnFallback: false,
    traditionalOffset: { dxEm: 0, dyEm: 0 },
    traditionalFallbackOffset: { dxEm: 0.24, dyEm: -0.22 },
    mainlandUsesHorizontal: true,
    mainlandOffset: { dxEm: 0.44, dyEm: -0.4 },
  },
  '、': {
    verticalForm: '︑',
    rotateOnFallback: false,
    traditionalOffset: { dxEm: 0, dyEm: 0 },
    traditionalFallbackOffset: { dxEm: 0.24, dyEm: -0.22 },
    mainlandUsesHorizontal: true,
    mainlandOffset: { dxEm: 0.44, dyEm: -0.4 },
  },
  '：': {
    verticalForm: '︓',
    rotateOnFallback: false,
    traditionalOffset: { dxEm: 0, dyEm: 0 },
    traditionalFallbackOffset: { dxEm: 0.2, dyEm: -0.15 },
    mainlandUsesHorizontal: true,
    mainlandOffset: { dxEm: 0.34, dyEm: -0.2 },
  },
  '；': {
    verticalForm: '︔',
    rotateOnFallback: false,
    traditionalOffset: { dxEm: 0, dyEm: 0 },
    traditionalFallbackOffset: { dxEm: 0.2, dyEm: -0.15 },
    mainlandUsesHorizontal: true,
    mainlandOffset: { dxEm: 0.34, dyEm: -0.2 },
  },
  '！': {
    verticalForm: '︕',
    rotateOnFallback: false,
    traditionalOffset: { dxEm: 0, dyEm: 0 },
    mainlandOffset: { dxEm: 0, dyEm: 0 },
  },
  '？': {
    verticalForm: '︖',
    rotateOnFallback: false,
    traditionalOffset: { dxEm: 0, dyEm: 0 },
    mainlandOffset: { dxEm: 0, dyEm: 0 },
  },
};

/**
 * All unique vertical presentation form characters used by VERTICAL_PUNCTUATION_TABLE,
 * preloaded via document.fonts.load() so unicode-range WebFont shards are always ready.
 */
export const ALL_VERTICAL_PUNCT_CHARS: string = Array.from(
  new Set(
    Object.values(VERTICAL_PUNCTUATION_TABLE)
      .map((entry) => entry.verticalForm)
      .join(''),
  ),
).join('');

/**
 * Resolves a punctuation token for vertical-rl Canvas rendering, honoring regional positioning
 * (`mainland` vs `traditional-center`) and automatic 90° clockwise fallback when a font lacks
 * Unicode vertical presentation glyphs.
 */
export function resolveVerticalPunctuation(
  text: string,
  style: VerticalPunctuationStyle,
  hasVerticalPunctuation = true,
): ResolvedVerticalPunctuation | null {
  const entry = VERTICAL_PUNCTUATION_TABLE[text];
  if (!entry) return null;

  // Mainland style shifts horizontal ，。、：； into the upper-right quadrant
  if (style === 'mainland' && entry.mainlandUsesHorizontal) {
    const off = entry.mainlandOffset ?? { dxEm: 0, dyEm: 0 };
    return {
      glyphs: Array.from(text),
      rotate90: false,
      dxEm: off.dxEm,
      dyEm: off.dyEm,
    };
  }

  // Font supports Unicode vertical presentation forms
  if (hasVerticalPunctuation) {
    const off =
      style === 'mainland'
        ? (entry.mainlandOffset ?? { dxEm: 0, dyEm: 0 })
        : (entry.traditionalOffset ?? { dxEm: 0, dyEm: 0 });
    return {
      glyphs: Array.from(entry.verticalForm),
      rotate90: false,
      dxEm: off.dxEm,
      dyEm: off.dyEm,
    };
  }

  // Missing vertical glyph fallback: rotate brackets/dashes 90° clockwise, or offset pause marks
  if (entry.rotateOnFallback) {
    const fallbackGlyphs =
      text === '“' || text === '”'
        ? [text === '“' ? '「' : '」']
        : text === '‘' || text === '’'
          ? [text === '‘' ? '『' : '』']
          : Array.from(text);
    return {
      glyphs: fallbackGlyphs,
      rotate90: true,
      dxEm: 0,
      dyEm: 0,
    };
  }

  const fallbackOff =
    style === 'mainland'
      ? (entry.mainlandOffset ?? { dxEm: 0, dyEm: 0 })
      : (entry.traditionalFallbackOffset ?? { dxEm: 0, dyEm: 0 });
  return {
    glyphs: Array.from(text),
    rotate90: false,
    dxEm: fallbackOff.dxEm,
    dyEm: fallbackOff.dyEm,
  };
}
