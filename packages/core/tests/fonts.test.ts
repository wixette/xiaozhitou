// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';
import {
  CanvasFontMeasurer,
  CURATED_FONTS,
  collectTemplateFontRequests,
  ensureFontsLoaded,
  extractUniqueChars,
  formatCssFont,
  resolveFontMetadata,
  SAMPLE_EDITORIAL_HORIZONTAL,
} from '../src/index.js';

describe('Stage 2 Font Registry, Loader & CanvasFontMeasurer', () => {
  it('resolves curated, custom, and fallback font metadata cleanly', () => {
    expect(CURATED_FONTS['noto-serif-sc']?.family).toBe('Noto Serif SC');
    expect(resolveFontMetadata('lxgw-wenkai').family).toBe('LXGW WenKai');
    expect(
      resolveFontMetadata('my-custom', {
        'my-custom': {
          id: 'my-custom',
          family: 'My Custom',
          displayName: 'My Custom',
          script: 'cjk',
          license: 'User',
        },
      }).family,
    ).toBe('My Custom');
    expect(resolveFontMetadata('UnknownFont').family).toBe('UnknownFont');
  });

  it('formats CSS font strings with safe quoting for spaced family names', () => {
    expect(formatCssFont('Noto Serif SC', 20, 400, 'normal', 'serif')).toBe(
      '400 20px "Noto Serif SC", serif',
    );
    expect(formatCssFont('Lora', 18, 700, 'italic', 'serif')).toBe('italic 700 18px Lora, serif');
  });

  it('deduplicates characters and loads unique unicode-range slices via FontFaceSet', async () => {
    expect(extractUniqueChars('小纸头\n小纸头\r\tAaA')).toBe('小纸头Aa');

    const requests = collectTemplateFontRequests(
      SAMPLE_EDITORIAL_HORIZONTAL,
      '3:4',
      '标题 Title',
      '正文内容',
    );
    expect(requests.length).toBeGreaterThanOrEqual(4);

    const loadSpy = vi.fn().mockResolvedValue([]);
    const mockFonts = {
      load: loadSpy,
      ready: Promise.resolve(),
    };

    const count = await ensureFontsLoaded(requests, mockFonts);
    expect(count).toBe(requests.length);
    expect(loadSpy).toHaveBeenCalledTimes(requests.length);

    // Gracefully tolerates load rejections and missing document.fonts in Node
    const failingFonts = { load: vi.fn().mockRejectedValue(new Error('network')) };
    await expect(ensureFontsLoaded(requests, failingFonts)).resolves.toBe(requests.length);
    await expect(ensureFontsLoaded(requests)).resolves.toBe(0);
  });

  it('caches CanvasFontMeasurer measurements and evicts when exceeding limit', () => {
    const measureSpy = vi.fn((text: string) => ({
      width: text.length * 10,
      actualBoundingBoxAscent: 16,
      actualBoundingBoxDescent: 4,
    }));
    const mockCtx = { font: '', measureText: measureSpy };

    const measurer = new CanvasFontMeasurer(mockCtx, 2);
    const font = { family: 'Inter', size: 20, weight: 400 as const, style: 'normal' as const };

    expect(measurer.measure('ab', font)).toEqual({ width: 20, ascent: 16, descent: 4 });
    expect(measurer.measure('ab', font)).toEqual({ width: 20, ascent: 16, descent: 4 });
    expect(measureSpy).toHaveBeenCalledTimes(1);
    expect(measurer.cacheSize).toBe(1);

    measurer.measure('cd', font);
    measurer.measure('ef', font); // triggers cache clear before inserting 3rd entry
    expect(measurer.cacheSize).toBe(1);

    measurer.clearCache();
    expect(measurer.cacheSize).toBe(0);
  });
});
