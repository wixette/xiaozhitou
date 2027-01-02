// SPDX-License-Identifier: Apache-2.0

import { ALL_VERTICAL_PUNCT_CHARS } from '../layout/vertical-punct.js';
import type { AspectRatioId } from '../presets/canvas.js';
import type { FontMetadata, TemplateSchema, TextRenderStyle } from '../schema/template.js';
import { formatStyleFontForScript } from './registry.js';

export interface FontFaceSetLike {
  load(font: string, text?: string): Promise<unknown>;
  readonly ready?: Promise<unknown>;
}

export interface FontLoadRequest {
  readonly cssFont: string;
  readonly sampleText: string;
}

/**
 * Deduplicates characters while preserving grapheme integrity so unicode-range WebFont
 * subsets load only the exact chunks needed by the user's input text.
 */
export function extractUniqueChars(text: string): string {
  const seen = new Set<string>();
  const chars: string[] = [];
  for (const ch of text) {
    if (ch === '\n' || ch === '\r' || ch === '\t') continue;
    if (!seen.has(ch)) {
      seen.add(ch);
      chars.push(ch);
    }
  }
  return chars.join('');
}

export function collectTemplateFontRequests(
  template: TemplateSchema,
  aspectRatio: AspectRatioId,
  titleText: string,
  bodyText: string,
  customFonts?: Readonly<Record<string, FontMetadata>>,
): FontLoadRequest[] {
  const layout = template.layouts[aspectRatio];
  const pagePatternChars = template.pageNumber?.pattern ?? '';
  const verticalPunctChars =
    template.bodyLayout.mode === 'vertical' ? ALL_VERTICAL_PUNCT_CHARS : '';
  const uniqueAll = extractUniqueChars(
    `${titleText}${bodyText}0123456789/IVXLCDM零一二三四五六七八九十百第页共，${pagePatternChars}${verticalPunctChars}`,
  );
  const sample = uniqueAll.length > 0 ? uniqueAll : '小纸头Aa';

  const dedup = new Map<string, FontLoadRequest>();
  const addStyle = (style: TextRenderStyle | undefined) => {
    if (!style) return;
    for (const script of ['cjk', 'latin'] as const) {
      const { cssFont } = formatStyleFontForScript(style, script, customFonts);
      if (!dedup.has(cssFont)) {
        dedup.set(cssFont, { cssFont, sampleText: sample });
      }
    }
  };

  addStyle(template.bodyStyle);
  if (template.titleStyle) {
    const titleLayout = layout?.title;
    const effectiveTitleStyle: TextRenderStyle = {
      ...template.titleStyle.style,
      ...(titleLayout?.fontSize ? { fontSize: titleLayout.fontSize } : {}),
      ...(titleLayout?.lineHeight ? { lineHeight: titleLayout.lineHeight } : {}),
    };
    addStyle(effectiveTitleStyle);
  }
  if (template.pageNumber?.enabled) {
    addStyle(template.pageNumber.style);
  }

  return Array.from(dedup.values());
}

/**
 * Explicitly triggers browser download of unicode-range WebFont shards before Canvas measurement
 * or rendering (avoids silent fallback to system fonts on Canvas 2D).
 */
export async function ensureFontsLoaded(
  requests: readonly FontLoadRequest[],
  fontFaceSet?: FontFaceSetLike,
): Promise<number> {
  const target: FontFaceSetLike | undefined =
    fontFaceSet ??
    (typeof document !== 'undefined' && 'fonts' in document
      ? (document.fonts as unknown as FontFaceSetLike)
      : undefined);

  if (!target) {
    return 0;
  }

  await Promise.all(
    requests.map((req) =>
      target.load(req.cssFont, req.sampleText).catch(() => {
        // Non-fatal: if a specific subset or user font is unavailable, fall back gracefully.
      }),
    ),
  );

  if (target.ready) {
    await target.ready;
  }

  return requests.length;
}
