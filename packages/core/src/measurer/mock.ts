// SPDX-License-Identifier: Apache-2.0

import type { FontMeasurer, FontSpec, TextMeasurement } from './types.js';

const CJK_OR_FULLWIDTH_RE =
  /[\u2E80-\u2EFF\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFE10-\uFE1F\uFE30-\uFE4F\uFF00-\uFFEF]/;

export interface MockFontMeasurerOptions {
  readonly cjkWidthRatio?: number;
  readonly latinWidthRatio?: number;
  readonly spaceWidthRatio?: number;
  readonly ascentRatio?: number;
  readonly descentRatio?: number;
}

/**
 * Deterministic FontMeasurer for Node.js unit tests and CI snapshots.
 * Ensures layout algorithm tests are 100% OS- and font-independent.
 */
export class MockFontMeasurer implements FontMeasurer {
  private readonly cjkWidthRatio: number;
  private readonly latinWidthRatio: number;
  private readonly spaceWidthRatio: number;
  private readonly ascentRatio: number;
  private readonly descentRatio: number;

  constructor(options: MockFontMeasurerOptions = {}) {
    this.cjkWidthRatio = options.cjkWidthRatio ?? 1.0;
    this.latinWidthRatio = options.latinWidthRatio ?? 0.55;
    this.spaceWidthRatio = options.spaceWidthRatio ?? 0.3;
    this.ascentRatio = options.ascentRatio ?? 0.82;
    this.descentRatio = options.descentRatio ?? 0.18;
  }

  measure(text: string, font: FontSpec): TextMeasurement {
    let width = 0;
    for (const ch of text) {
      if (ch === ' ') {
        width += font.size * this.spaceWidthRatio;
      } else if (CJK_OR_FULLWIDTH_RE.test(ch)) {
        width += font.size * this.cjkWidthRatio;
      } else {
        width += font.size * this.latinWidthRatio;
      }
    }

    return {
      width: Math.round(width * 1000) / 1000,
      ascent: Math.round(font.size * this.ascentRatio * 1000) / 1000,
      descent: Math.round(font.size * this.descentRatio * 1000) / 1000,
    };
  }
}
