// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { type FontSpec, MockFontMeasurer } from '../src/index.js';

const BASE_FONT: FontSpec = {
  family: 'MockSans',
  size: 20,
  weight: 400,
  style: 'normal',
};

describe('MockFontMeasurer', () => {
  it('deterministically measures CJK, Latin and mixed text', () => {
    const measurer = new MockFontMeasurer();

    expect(measurer.measure('小纸头', BASE_FONT)).toEqual({
      width: 60,
      ascent: 16.4,
      descent: 3.6,
    });

    expect(measurer.measure('Hi!', BASE_FONT)).toEqual({
      width: 33,
      ascent: 16.4,
      descent: 3.6,
    });

    // 2 CJK (40) + 1 space (6) + 2 Latin (22) = 68
    expect(measurer.measure('中文 AB', BASE_FONT).width).toBe(68);
  });

  it('supports custom metric ratios', () => {
    const measurer = new MockFontMeasurer({
      cjkWidthRatio: 1.05,
      latinWidthRatio: 0.5,
      spaceWidthRatio: 0.25,
      ascentRatio: 0.8,
      descentRatio: 0.2,
    });

    expect(measurer.measure('字 a', { ...BASE_FONT, size: 10 })).toEqual({
      width: 18,
      ascent: 8,
      descent: 2,
    });
  });
});
