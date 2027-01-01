// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  isCjkChar,
  isCjkClosePunct,
  isCjkOpenPunct,
  normalizeNewlines,
  splitIntoParagraphs,
  splitIntoScriptRuns,
  tokenizeText,
} from '../src/index.js';

describe('Stage 1 Tokenizer (Intl.Segmenter)', () => {
  it('normalizes CRLF and CR line endings', () => {
    expect(normalizeNewlines('a\r\nb\rc')).toBe('a\nb\nc');
  });

  it('classifies CJK chars, open/close/connect punctuation and intact Latin words', () => {
    const tokens = tokenizeText('《小纸头》v0.0.2——don\'t break, 请看……OK!');
    expect(tokens.map((t) => [t.kind, t.text])).toEqual([
      ['cjk-punct-open', '《'],
      ['cjk-char', '小'],
      ['cjk-char', '纸'],
      ['cjk-char', '头'],
      ['cjk-punct-close', '》'],
      ['latin-word', 'v0.0.2'],
      ['cjk-punct-connect', '——'],
      ['latin-word', "don't"],
      ['whitespace', ' '],
      ['latin-word', 'break'],
      ['latin-punct', ','],
      ['whitespace', ' '],
      ['cjk-char', '请'],
      ['cjk-char', '看'],
      ['cjk-punct-connect', '……'],
      ['latin-word', 'OK'],
      ['latin-punct', '!'],
    ]);

    expect(isCjkChar('纸')).toBe(true);
    expect(isCjkChar('A')).toBe(false);
    expect(isCjkOpenPunct('「')).toBe(true);
    expect(isCjkClosePunct('。')).toBe(true);
  });

  it('merges contiguous same-script tokens into ScriptRuns', () => {
    const runs = splitIntoScriptRuns('你好世界 Hello World 2027年！');
    expect(runs).toEqual([
      { script: 'cjk', text: '你好世界' },
      { script: 'latin', text: ' Hello World 2027' },
      { script: 'cjk', text: '年！' },
    ]);
  });

  it('splits paragraphs while tracking blank-line-separated stanzas', () => {
    const paras = splitIntoParagraphs('\n床前明月光\n疑是地上霜\n\n举头望明月\n\n\n低头思故乡\n');
    expect(paras).toEqual([
      { text: '床前明月光', stanzaIndex: 0 },
      { text: '疑是地上霜', stanzaIndex: 0 },
      { text: '举头望明月', stanzaIndex: 1 },
      { text: '低头思故乡', stanzaIndex: 2 },
    ]);

    expect(splitIntoParagraphs('   \n\n  ')).toEqual([]);
  });
});
