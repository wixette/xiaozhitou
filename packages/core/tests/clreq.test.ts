// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  applyPunctuationSqueeze,
  expandJustifiedRuns,
  getConsecutivePunctSqueezeEm,
  type LaidOutLine,
  MeasurerHorizontalBreaker,
  MockFontMeasurer,
  SAMPLE_EDITORIAL_HORIZONTAL,
} from '../src/index.js';

describe('Stage 3B CLREQ Chinese Typography Polish', () => {
  it('detects consecutive full-width CJK punctuation compression pairs accurately', () => {
    expect(getConsecutivePunctSqueezeEm('，', '“')).toBeGreaterThan(0.35);
    expect(getConsecutivePunctSqueezeEm('》', '，')).toBeGreaterThan(0.35);
    expect(getConsecutivePunctSqueezeEm('（', '《')).toBeGreaterThan(0.35);
    expect(getConsecutivePunctSqueezeEm('字', '，')).toBe(0);
    expect(getConsecutivePunctSqueezeEm('字', '字')).toBe(0);
  });

  it('compresses consecutive punctuation runs and reduces visual line width when punctuationSqueeze is enabled', () => {
    const breaker = new MeasurerHorizontalBreaker(new MockFontMeasurer());
    const style = SAMPLE_EDITORIAL_HORIZONTAL.bodyStyle; // fontSize = 20

    const text = '读《小纸头》，“排版”如诗（《宋词》），令人欣喜。';
    const unsqueezed = breaker.breakParagraph(text, 800, style, {
      cjkLatinGapEm: 0.22,
      kinsoku: true,
      punctuationSqueeze: false,
      firstLineIndentPx: 0,
    });
    const squeezed = breaker.breakParagraph(text, 800, style, {
      cjkLatinGapEm: 0.22,
      kinsoku: true,
      punctuationSqueeze: true,
      firstLineIndentPx: 0,
    });

    expect(unsqueezed.length).toBe(1);
    expect(squeezed.length).toBe(1);
    // Compressed pairs: 》,  ,“  （《  》）  ）,  -> significant width reduction!
    expect((squeezed[0]?.width ?? 0) < (unsqueezed[0]?.width ?? 0) - 20).toBe(true);
    expect((squeezed[0]?.runs.length ?? 0) > 1).toBe(true);

    // No-op when disabled
    const unchanged = applyPunctuationSqueeze(unsqueezed[0] as LaidOutLine, false);
    expect(unchanged).toBe(unsqueezed[0]);
  });

  it('enforces line-start and line-end kinsoku rules across dense punctuation and double marks', () => {
    const breaker = new MeasurerHorizontalBreaker(new MockFontMeasurer());
    const style = SAMPLE_EDITORIAL_HORIZONTAL.bodyStyle; // 20px CJK

    // Width = 120px fits 6 CJK chars. Test opening punct at char 6 ('「') and closing punct at char 7 ('，').
    const lines = breaker.breakParagraph(
      '一二三四五「六七八九十」，十一二三四五……结束。',
      120,
      style,
      {
        cjkLatinGapEm: 0.2,
        kinsoku: true,
        punctuationSqueeze: true,
        firstLineIndentPx: 0,
      },
    );

    expect(lines.length).toBeGreaterThanOrEqual(3);
    for (const line of lines) {
      const full = line.runs.map((r) => r.text).join('');
      // Opening bracket must not be orphaned at line end
      expect(full.endsWith('「')).toBe(false);
      // Closing punctuation / ellipsis must not start a line
      expect(full.startsWith('」')).toBe(false);
      expect(full.startsWith('，')).toBe(false);
      expect(full.startsWith('。')).toBe(false);
      expect(full.startsWith('……')).toBe(false);
    }
  });

  it('expands non-final lines cleanly under justify while preserving final lines and intact Latin words', () => {
    const breaker = new MeasurerHorizontalBreaker(new MockFontMeasurer());
    const style = SAMPLE_EDITORIAL_HORIZONTAL.bodyStyle;

    const lines = breaker.breakParagraph(
      '中文排版配合 English 单词混排时，两端对齐应当让左右边界整齐自然。',
      260,
      style,
      {
        cjkLatinGapEm: 0.22,
        kinsoku: true,
        punctuationSqueeze: true,
        firstLineIndentPx: 0,
      },
    );

    expect(lines.length).toBeGreaterThanOrEqual(2);
    const first = lines[0] as LaidOutLine;
    const last = lines[lines.length - 1] as LaidOutLine;

    const justifiedFirst = expandJustifiedRuns(first, 260);
    // Non-final line expands to target width (260) when slack is within threshold
    if (260 - first.width > 0.5 && 260 - first.width <= 260 * 0.22) {
      expect(justifiedFirst.width).toBeCloseTo(260, 1);
    }
    // Latin words remain unbroken inside their run
    expect(justifiedFirst.runs.some((r) => r.text.includes('English'))).toBe(true);

    // Final line of paragraph is never stretched
    const justifiedLast = expandJustifiedRuns(last, 220);
    expect(justifiedLast).toBe(last);
  });
});
