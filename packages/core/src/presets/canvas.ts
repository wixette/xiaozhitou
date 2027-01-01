// SPDX-License-Identifier: Apache-2.0

export const CANVAS_ASPECT_RATIOS = ['3:4', '4:5', '1:1', '9:16', '4:3'] as const;

export type AspectRatioId = (typeof CANVAS_ASPECT_RATIOS)[number];

export type ExportQuality = 'standard' | 'hd';

export const EXPORT_SCALES: Record<ExportQuality, 2 | 3> = {
  standard: 2,
  hd: 3,
} as const;

export interface Dimensions {
  readonly width: number;
  readonly height: number;
}

export interface CanvasPreset {
  readonly id: AspectRatioId;
  readonly label: string;
  readonly description: string;
  readonly logical: Dimensions;
  readonly standard: Dimensions;
  readonly hd: Dimensions;
}

function makePreset(
  id: AspectRatioId,
  label: string,
  description: string,
  logicalWidth: number,
  logicalHeight: number,
): CanvasPreset {
  return {
    id,
    label,
    description,
    logical: { width: logicalWidth, height: logicalHeight },
    standard: {
      width: logicalWidth * EXPORT_SCALES.standard,
      height: logicalHeight * EXPORT_SCALES.standard,
    },
    hd: {
      width: logicalWidth * EXPORT_SCALES.hd,
      height: logicalHeight * EXPORT_SCALES.hd,
    },
  };
}

export const CANVAS_PRESETS: Record<AspectRatioId, CanvasPreset> = {
  '3:4': makePreset('3:4', '3:4 竖图', '小红书主力竖图、朋友圈竖图（默认推荐）', 540, 720),
  '4:5': makePreset('4:5', '4:5 竖图', 'Instagram 信息流最大竖图', 540, 675),
  '1:1': makePreset('1:1', '1:1 方图', '微信朋友圈九宫格、Instagram 经典方图', 540, 540),
  '9:16': makePreset(
    '9:16',
    '9:16 全屏竖图',
    'Instagram Story、小红书/朋友圈全屏竖图、长竖排诗',
    540,
    960,
  ),
  '4:3': makePreset('4:3', '4:3 横图', '横版明信片卡片、桌面端/博客分享配图', 720, 540),
};

export function isAspectRatioId(value: unknown): value is AspectRatioId {
  return typeof value === 'string' && (CANVAS_ASPECT_RATIOS as readonly string[]).includes(value);
}

export function getCanvasPreset(ratio: AspectRatioId): CanvasPreset {
  return CANVAS_PRESETS[ratio];
}

export function getExportDimensions(ratio: AspectRatioId, quality: ExportQuality): Dimensions {
  const preset = CANVAS_PRESETS[ratio];
  return quality === 'hd' ? preset.hd : preset.standard;
}

export function estimateRgbaBytes(ratio: AspectRatioId, quality: ExportQuality): number {
  const { width, height } = getExportDimensions(ratio, quality);
  return width * height * 4;
}
