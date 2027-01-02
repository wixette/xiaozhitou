// SPDX-License-Identifier: Apache-2.0

import type { FontMeasurer } from '../measurer/types.js';
import type { AspectRatioId } from '../presets/canvas.js';
import type {
  FontMetadata,
  PaginationStrategy,
  TemplateSchema,
  TextRenderStyle,
} from '../schema/template.js';
import type { TextScript } from '../tokenizer/segmenter.js';

export interface LaidOutRun {
  readonly text: string;
  readonly script: TextScript;
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly fontWeight: 400 | 500 | 600 | 700;
  readonly fontStyle: 'normal' | 'italic';
  readonly xOffset: number;
  readonly width: number;
  readonly baselineOffsetPx: number;
}

export interface LaidOutLine {
  readonly runs: readonly LaidOutRun[];
  readonly width: number;
  readonly isParagraphEnd: boolean;
}

export interface LaidOutParagraph {
  readonly stanzaIndex: number;
  readonly lines: readonly LaidOutLine[];
}

export interface HorizontalBreakOptions {
  readonly cjkLatinGapEm: number;
  readonly kinsoku: boolean;
  readonly firstLineIndentPx: number;
  readonly customFonts?: Readonly<Record<string, FontMetadata>>;
}

export interface HorizontalLineBreaker {
  breakParagraph(
    text: string,
    maxWidth: number,
    style: TextRenderStyle,
    options: HorizontalBreakOptions,
  ): LaidOutLine[];
}

export interface LayoutDocumentInput {
  readonly template: TemplateSchema;
  readonly aspectRatio?: AspectRatioId;
  readonly title: string;
  readonly body: string;
  /** Optional pagination strategy override (useful for testing/previewing strategies) */
  readonly paginationOverride?: PaginationStrategy;
  readonly customFonts?: Readonly<Record<string, FontMetadata>>;
  /**
   * Optional custom FontMeasurer (e.g. MockFontMeasurer in Node tests).
   * When omitted in browser runtimes, @chenglou/pretext is used automatically.
   */
  readonly measurer?: FontMeasurer;
  /** Optional explicit line breaker override */
  readonly lineBreaker?: HorizontalLineBreaker;
}
