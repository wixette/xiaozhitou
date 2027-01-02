// SPDX-License-Identifier: Apache-2.0

export type TokenKind =
  | 'cjk-char'
  | 'cjk-punct-open'
  | 'cjk-punct-close'
  | 'cjk-punct-connect'
  | 'latin-word'
  | 'latin-punct'
  | 'whitespace'
  | 'newline';

export type TextScript = 'cjk' | 'latin';

export interface TextToken {
  readonly kind: TokenKind;
  readonly script: TextScript;
  readonly text: string;
}

export interface ScriptRun {
  readonly script: TextScript;
  readonly text: string;
}

const CJK_CHAR_RE =
  /[\u2E80-\u2EFF\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFE10-\uFE1F\uFE30-\uFE4F\uFF00-\uFFEF]/;

const CJK_OPEN_PUNCT = new Set(['（', '《', '「', '『', '【', '〈', '〔', '〖', '“', '‘', '〝']);
const CJK_CLOSE_PUNCT = new Set([
  '，',
  '。',
  '、',
  '！',
  '？',
  '；',
  '：',
  '）',
  '》',
  '」',
  '』',
  '】',
  '〉',
  '〕',
  '〗',
  '”',
  '’',
  '〟',
  '·',
  '～',
]);
const CONNECT_PAIRS = new Set(['——', '……', '──']);
const LATIN_WORD_CHAR_RE = /^[A-Za-z0-9À-ÖØ-öø-ÿ]$/;
const LATIN_INTERNAL_JOIN_RE = /^['’\-._/:]$/;

const graphemeSegmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' });

export function isCjkChar(char: string): boolean {
  return CJK_CHAR_RE.test(char);
}

export function isCjkOpenPunct(char: string): boolean {
  return CJK_OPEN_PUNCT.has(char);
}

export function isCjkClosePunct(char: string): boolean {
  return CJK_CLOSE_PUNCT.has(char);
}

/**
 * Normalizes line endings (\r\n / \r -> \n).
 */
export function normalizeNewlines(text: string): string {
  return text.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
}

/**
 * Splits a single line or paragraph of mixed CJK + Latin text into atomic typographic tokens
 * using native Intl.Segmenter (grapheme-safe for surrogate pairs and combining marks).
 */
export function tokenizeText(rawText: string): TextToken[] {
  const text = normalizeNewlines(rawText);
  const graphemes: string[] = [];
  for (const seg of graphemeSegmenter.segment(text)) {
    graphemes.push(seg.segment);
  }

  const tokens: TextToken[] = [];
  let i = 0;

  while (i < graphemes.length) {
    const ch = graphemes[i] as string;

    if (ch === '\n') {
      tokens.push({ kind: 'newline', script: 'latin', text: '\n' });
      i += 1;
      continue;
    }

    if (ch === ' ' || ch === '\t') {
      let ws = ch;
      i += 1;
      while (i < graphemes.length && (graphemes[i] === ' ' || graphemes[i] === '\t')) {
        ws += graphemes[i] as string;
        i += 1;
      }
      tokens.push({ kind: 'whitespace', script: 'latin', text: ws });
      continue;
    }

    // Indivisible double punctuation (——, ……)
    if (i + 1 < graphemes.length) {
      const pair = ch + (graphemes[i + 1] as string);
      if (CONNECT_PAIRS.has(pair)) {
        tokens.push({ kind: 'cjk-punct-connect', script: 'cjk', text: pair });
        i += 2;
        continue;
      }
    }

    if (CJK_OPEN_PUNCT.has(ch)) {
      tokens.push({ kind: 'cjk-punct-open', script: 'cjk', text: ch });
      i += 1;
      continue;
    }

    if (CJK_CLOSE_PUNCT.has(ch)) {
      tokens.push({ kind: 'cjk-punct-close', script: 'cjk', text: ch });
      i += 1;
      continue;
    }

    if (CJK_CHAR_RE.test(ch)) {
      tokens.push({ kind: 'cjk-char', script: 'cjk', text: ch });
      i += 1;
      continue;
    }

    if (LATIN_WORD_CHAR_RE.test(ch)) {
      let word = ch;
      i += 1;
      while (i < graphemes.length) {
        const next = graphemes[i] as string;
        if (LATIN_WORD_CHAR_RE.test(next)) {
          word += next;
          i += 1;
        } else if (
          LATIN_INTERNAL_JOIN_RE.test(next) &&
          i + 1 < graphemes.length &&
          LATIN_WORD_CHAR_RE.test(graphemes[i + 1] as string)
        ) {
          word += next;
          i += 1;
        } else {
          break;
        }
      }
      tokens.push({ kind: 'latin-word', script: 'latin', text: word });
      continue;
    }

    tokens.push({ kind: 'latin-punct', script: 'latin', text: ch });
    i += 1;
  }

  return tokens;
}

/**
 * Splits a single-line string into contiguous CJK vs Latin script runs for mixed-font rendering.
 * Whitespace inherits the surrounding Latin context when adjacent to Latin, keeping words smooth.
 */
export function splitIntoScriptRuns(text: string): ScriptRun[] {
  const tokens = tokenizeText(text);
  const runs: ScriptRun[] = [];

  for (const token of tokens) {
    if (token.kind === 'newline') continue;
    const prev = runs[runs.length - 1];
    if (prev && prev.script === token.script) {
      runs[runs.length - 1] = { script: prev.script, text: prev.text + token.text };
    } else {
      runs.push({ script: token.script, text: token.text });
    }
  }

  return runs;
}

export interface TextParagraph {
  readonly text: string;
  /** Index of the stanza (blank-line separated group) this paragraph belongs to */
  readonly stanzaIndex: number;
}

/**
 * Splits user body text into structured paragraphs while tracking blank-line-separated stanzas
 * for deterministic 'greedy' | 'paragraph' | 'stanza' pagination.
 */
export function splitIntoParagraphs(rawText: string): TextParagraph[] {
  const normalized = normalizeNewlines(rawText).trim();
  if (!normalized) return [];

  const rawLines = normalized.split('\n');
  const paragraphs: TextParagraph[] = [];
  let stanzaIndex = 0;
  let lastWasBlank = false;

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      if (paragraphs.length > 0 && !lastWasBlank) {
        stanzaIndex += 1;
      }
      lastWasBlank = true;
      continue;
    }
    lastWasBlank = false;
    paragraphs.push({ text: trimmed, stanzaIndex });
  }

  return paragraphs;
}
