// SPDX-License-Identifier: Apache-2.0

import { formatCssFont } from '../fonts/registry.js';
import type { FontMeasurer, FontSpec, TextMeasurement } from './types.js';

export interface CanvasMeasureContextLike {
  font: string;
  measureText(text: string): {
    readonly width: number;
    readonly actualBoundingBoxAscent?: number;
    readonly actualBoundingBoxDescent?: number;
    readonly fontBoundingBoxAscent?: number;
    readonly fontBoundingBoxDescent?: number;
  };
}

/**
 * Browser Canvas 2D FontMeasurer with per-(font, text) caching.
 */
export class CanvasFontMeasurer implements FontMeasurer {
  private readonly ctx: CanvasMeasureContextLike;
  private readonly cache = new Map<string, TextMeasurement>();
  private readonly maxCacheEntries: number;

  constructor(ctx?: CanvasMeasureContextLike, maxCacheEntries = 20_000) {
    if (ctx) {
      this.ctx = ctx;
    } else if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(1, 1);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Unable to acquire 2D context from OffscreenCanvas.');
      this.ctx = context;
    } else if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Unable to acquire 2D context from HTMLCanvasElement.');
      this.ctx = context;
    } else {
      throw new Error('CanvasFontMeasurer requires a browser Canvas context or injected ctx.');
    }
    this.maxCacheEntries = maxCacheEntries;
  }

  measure(text: string, font: FontSpec): TextMeasurement {
    const cssFont = formatCssFont(font.family, font.size, font.weight, font.style);
    const key = `${cssFont}\u0000${text}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    this.ctx.font = cssFont;
    const metrics = this.ctx.measureText(text);
    const result: TextMeasurement = {
      width: metrics.width,
      ascent: metrics.actualBoundingBoxAscent ?? metrics.fontBoundingBoxAscent ?? font.size * 0.82,
      descent:
        metrics.actualBoundingBoxDescent ?? metrics.fontBoundingBoxDescent ?? font.size * 0.18,
    };

    if (this.cache.size >= this.maxCacheEntries) {
      this.cache.clear();
    }
    this.cache.set(key, result);
    return result;
  }

  clearCache(): void {
    this.cache.clear();
  }

  get cacheSize(): number {
    return this.cache.size;
  }
}
