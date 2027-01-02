// SPDX-License-Identifier: Apache-2.0

import type { FontMetadata, TextRenderStyle } from '../schema/template.js';

export const CURATED_FONTS: Record<string, FontMetadata> = {
  'noto-serif-sc': {
    id: 'noto-serif-sc',
    family: 'Noto Serif SC',
    displayName: '思源宋体 (Noto Serif SC)',
    script: 'cjk',
    license: 'SIL OFL 1.1',
    baselineOffsetRatio: 0,
    hasVerticalPunctuation: true,
  },
  'noto-serif-tc': {
    id: 'noto-serif-tc',
    family: 'Noto Serif SC',
    displayName: '思源宋体 · 繁 (Noto Serif TC)',
    script: 'cjk',
    license: 'SIL OFL 1.1',
    baselineOffsetRatio: 0,
    hasVerticalPunctuation: true,
  },
  'lxgw-wenkai': {
    id: 'lxgw-wenkai',
    family: 'LXGW WenKai',
    displayName: '霞鹜文楷 (LXGW WenKai)',
    script: 'cjk',
    license: 'SIL OFL 1.1',
    baselineOffsetRatio: 0.02,
    hasVerticalPunctuation: true,
  },
  lora: {
    id: 'lora',
    family: 'Lora',
    displayName: 'Lora',
    script: 'latin',
    license: 'SIL OFL 1.1',
    baselineOffsetRatio: 0.02,
  },
  inter: {
    id: 'inter',
    family: 'Inter',
    displayName: 'Inter',
    script: 'latin',
    license: 'SIL OFL 1.1',
    baselineOffsetRatio: 0.01,
  },
};

export function resolveFontMetadata(
  fontId: string,
  customFonts?: Readonly<Record<string, FontMetadata>>,
): FontMetadata {
  const custom = customFonts?.[fontId];
  if (custom) return custom;

  const curated = CURATED_FONTS[fontId];
  if (curated) return curated;

  return {
    id: fontId,
    family: fontId,
    displayName: fontId,
    script: 'latin',
    license: 'User-Provided',
    baselineOffsetRatio: 0,
  };
}

export function formatCssFont(
  family: string,
  size: number,
  weight: 400 | 500 | 600 | 700,
  style: 'normal' | 'italic',
  fallback = 'sans-serif',
): string {
  const safeFamily = family.includes(' ') ? `"${family}"` : family;
  const stylePart = style === 'italic' ? 'italic ' : '';
  return `${stylePart}${weight} ${size}px ${safeFamily}, ${fallback}`;
}

export function formatStyleFontForScript(
  style: TextRenderStyle,
  script: 'cjk' | 'latin',
  customFonts?: Readonly<Record<string, FontMetadata>>,
): { readonly cssFont: string; readonly family: string; readonly baselineOffsetPx: number } {
  const fontId = script === 'cjk' ? style.cjkFontId : style.latinFontId;
  const meta = resolveFontMetadata(fontId, customFonts);
  const fallback = script === 'cjk' ? 'serif' : 'sans-serif';
  return {
    cssFont: formatCssFont(
      meta.family,
      style.fontSize,
      style.fontWeight,
      style.fontStyle,
      fallback,
    ),
    family: meta.family,
    baselineOffsetPx: (meta.baselineOffsetRatio ?? 0) * style.fontSize,
  };
}
