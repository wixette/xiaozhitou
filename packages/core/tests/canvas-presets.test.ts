// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  CANVAS_ASPECT_RATIOS,
  CANVAS_PRESETS,
  EXPORT_SCALES,
  estimateRgbaBytes,
  getCanvasPreset,
  getExportDimensions,
  isAspectRatioId,
} from '../src/index.js';

describe('CanvasPreset specifications (ADR-008)', () => {
  it('defines all 5 fixed aspect ratios with exact integer 1x, 2x and 3x dimensions', () => {
    expect(CANVAS_ASPECT_RATIOS).toEqual(['3:4', '4:5', '1:1', '9:16', '4:3']);

    for (const ratio of CANVAS_ASPECT_RATIOS) {
      const preset = getCanvasPreset(ratio);
      expect(preset).toBe(CANVAS_PRESETS[ratio]);

      expect(Number.isInteger(preset.logical.width)).toBe(true);
      expect(Number.isInteger(preset.logical.height)).toBe(true);

      expect(preset.standard).toEqual({
        width: preset.logical.width * EXPORT_SCALES.standard,
        height: preset.logical.height * EXPORT_SCALES.standard,
      });
      expect(preset.hd).toEqual({
        width: preset.logical.width * EXPORT_SCALES.hd,
        height: preset.logical.height * EXPORT_SCALES.hd,
      });

      const [rw, rh] = ratio.split(':').map(Number);
      expect(preset.logical.width * (rh as number)).toBe(preset.logical.height * (rw as number));
    }
  });

  it('matches documented social platform dimensions for standard (2x) and hd (3x)', () => {
    expect(getExportDimensions('3:4', 'standard')).toEqual({ width: 1080, height: 1440 });
    expect(getExportDimensions('3:4', 'hd')).toEqual({ width: 1620, height: 2160 });
    expect(getExportDimensions('4:5', 'standard')).toEqual({ width: 1080, height: 1350 });
    expect(getExportDimensions('1:1', 'standard')).toEqual({ width: 1080, height: 1080 });
    expect(getExportDimensions('9:16', 'hd')).toEqual({ width: 1620, height: 2880 });
    expect(getExportDimensions('4:3', 'hd')).toEqual({ width: 2160, height: 1620 });
  });

  it('keeps worst-case HD RGBA canvas memory within safe mobile budget (< 20 MB)', () => {
    const worstCaseBytes = estimateRgbaBytes('9:16', 'hd');
    expect(worstCaseBytes).toBe(1620 * 2880 * 4);
    expect(worstCaseBytes).toBeLessThan(20 * 1024 * 1024);
  });

  it('validates aspect ratio identifiers safely', () => {
    expect(isAspectRatioId('3:4')).toBe(true);
    expect(isAspectRatioId('16:9')).toBe(false);
    expect(isAspectRatioId(null)).toBe(false);
    expect(isAspectRatioId(34)).toBe(false);
  });
});
