// SPDX-License-Identifier: Apache-2.0

import type { AspectRatioId } from '../presets/canvas.js';

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Padding {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export type ImageFitMode = 'contain' | 'cover' | 'fill';
export type ImagePosition = 'center' | 'top' | 'bottom' | 'left' | 'right';

export type BackgroundSpec =
  | {
      readonly type: 'solid';
      readonly color: string;
    }
  | {
      readonly type: 'gradient';
      readonly angleDeg: number;
      readonly stops: ReadonlyArray<{ readonly offset: number; readonly color: string }>;
    }
  | {
      readonly type: 'image';
      readonly src: string;
      readonly fit?: ImageFitMode;
      readonly objectPosition?: ImagePosition;
      readonly opacity?: number;
    };

export interface FontMetadata {
  readonly id: string;
  readonly family: string;
  readonly displayName: string;
  readonly script: 'cjk' | 'latin';
  readonly license: string;
  readonly baselineOffsetRatio?: number;
  readonly hasVerticalPunctuation?: boolean;
}

export interface TemplateFontsConfig {
  /** 1 to 2 curated CJK font IDs */
  readonly cjk: readonly string[];
  /** 1 to 2 curated Latin font IDs */
  readonly latin: readonly string[];
}

export interface TextStrokeStyle {
  readonly color: string;
  readonly width: number;
}

export interface TextRenderStyle {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly fontWeight: 400 | 500 | 600 | 700;
  readonly fontStyle: 'normal' | 'italic';
  readonly fill: string;
  readonly stroke?: TextStrokeStyle;
  readonly cjkFontId: string;
  readonly latinFontId: string;
  readonly letterSpacing?: number;
}

/**
 * Template-level title visual style shared consistently across all supported aspect ratios.
 */
export interface TemplateTitleStyle {
  readonly style: TextRenderStyle;
  readonly align: 'left' | 'center' | 'right';
}

export interface CurveTitleConfig {
  /** Standard SVG path data string (single smooth curve, no sharp self-intersections) */
  readonly path: string;
  /** Minimum font size when shrinking to fit curve arc length */
  readonly minFontSize: number;
  /** Fall back to straight title if still overflowing at minFontSize */
  readonly fallbackToStraight: boolean;
}

/**
 * Per-aspect-ratio title geometry (position, curve path, and optional size tuning).
 * Visual identity (font family, weight, fill, stroke, align) is inherited from TemplateSchema.titleStyle.
 */
export interface AspectTitleLayout {
  readonly bounds: Rect;
  /** Optional per-ratio fontSize override for tighter/taller aspect ratios */
  readonly fontSize?: number;
  /** Optional per-ratio lineHeight override paired with fontSize */
  readonly lineHeight?: number;
  readonly curve?: CurveTitleConfig;
}

export type ObstacleShape =
  | {
      readonly type: 'rect';
      readonly rect: Rect;
    }
  | {
      readonly type: 'circle';
      readonly cx: number;
      readonly cy: number;
      readonly radius: number;
    }
  | {
      readonly type: 'polygon';
      readonly points: readonly Point[];
    };

export interface GridDimensions {
  readonly rows: number;
  readonly cols: number;
}

export interface GridCutout {
  readonly row: number;
  readonly col: number;
  readonly rowSpan: number;
  readonly colSpan: number;
}

export type ImageSourceSpec =
  | { readonly type: 'single'; readonly src: string }
  | { readonly type: 'pool'; readonly srcs: readonly string[] };

export type PageScope = 'first' | 'middle' | 'last' | 'all';
export type ForegroundInteraction = 'wrap' | 'skip' | 'overlay';

export interface ForegroundImageSpec {
  readonly id: string;
  readonly source: ImageSourceSpec;
  readonly pageScope: PageScope;
  readonly renderRect: Rect;
  /** Image scaling strategy inside renderRect (defaults to 'contain') */
  readonly fit?: ImageFitMode;
  /** Alignment anchor when fit is 'cover' or 'contain' (defaults to 'center') */
  readonly objectPosition?: ImagePosition;
  /** Optional rounded corners in logical pixels */
  readonly borderRadius?: number;
  readonly interaction: ForegroundInteraction;
  /** Gap spacing around the image/obstacle for wrap, skip, and pattern cutout (defaults to 12) */
  readonly margin?: number | Padding;
  /** Required when interaction === 'wrap' (ADR-004: single-side wrap only) */
  readonly wrapSide?: 'left' | 'right';
  /** Optional custom contour; defaults to renderRect when omitted */
  readonly obstacle?: ObstacleShape;
  /** Optional integer grid block cutout for grid mode templates */
  readonly gridCutout?: GridCutout;
  readonly opacity?: number;
  readonly zIndex?: number;
}

export type PatternLineStyle = 'solid' | 'dashed';

export type PaperPatternKind =
  | {
      readonly type: 'ruled-horizontal';
      readonly spacing: number;
      readonly offsetY?: number;
      readonly color: string;
      readonly lineWidth: number;
      readonly lineStyle?: PatternLineStyle;
    }
  | {
      readonly type: 'ruled-vertical';
      readonly spacing: number;
      readonly offsetX?: number;
      readonly color: string;
      readonly lineWidth: number;
      readonly lineStyle?: PatternLineStyle;
    }
  | {
      readonly type: 'square-grid';
      readonly cellSize: number;
      readonly color: string;
      readonly lineWidth: number;
      readonly lineStyle?: PatternLineStyle;
    }
  | {
      readonly type: 'dot-grid';
      readonly cellSize: number;
      readonly dotRadius: number;
      readonly color: string;
    };

/**
 * Template-level pure visual notebook paper pattern shared consistently across all aspect ratios
 * (ADR-003). Per-ratio custom Rect overrides can be supplied via AspectRatioLayoutSpec.paperPatternRegion.
 * Disallowed when bodyLayout.mode === 'grid'.
 */
export interface PaperPatternSpec {
  /** Default region mode: 'body' adapts to each ratio's bodyBounds; 'canvas' fills full logical card */
  readonly region: 'body' | 'canvas';
  /** Whether to clip out emitted non-overlay foreground image safe areas (defaults to true) */
  readonly avoidForegroundImages?: boolean;
  readonly pattern: PaperPatternKind;
}

export interface HorizontalBodyLayout {
  readonly mode: 'horizontal';
  readonly align: 'left' | 'center' | 'justify';
  readonly paragraphGap: number;
  readonly firstLineIndentEm?: number;
  readonly clreq: {
    readonly kinsoku: boolean;
    readonly cjkLatinGapEm: number;
    readonly punctuationSqueeze: boolean;
  };
}

export interface GridBodyLayout {
  readonly mode: 'grid';
  /** Optional default row count; when omitted, auto-derived from each ratio's bodyBounds height */
  readonly rows?: number;
  /** Optional default column count; when omitted, auto-derived from each ratio's bodyBounds width */
  readonly cols?: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
  readonly rowGap: number;
  readonly gridBorder: {
    readonly color: string;
    readonly width: number;
  };
  /** Optional paragraph first-line indent in cells (e.g., 2 for classic Chinese manuscript 空两格) */
  readonly firstLineIndentCells?: number;
  /** ADR-005: hang line-start prohibited punctuation at right margin of previous line */
  readonly punctuationHanging: boolean;
  /** ADR-005: lay out English words continuously across ceil(w/cellWidth) cells */
  readonly englishCrossCell: boolean;
  readonly hideInnerLinesForEnglish: boolean;
}

export type VerticalEnglishOrientation = 'sideways' | 'tate-chu-yoko' | 'upright';
export type VerticalPunctuationStyle = 'mainland' | 'traditional-center';

export interface VerticalBodyLayout {
  readonly mode: 'vertical';
  readonly writingMode: 'vertical-rl';
  readonly columnGap: number;
  readonly englishOrientation: VerticalEnglishOrientation;
  readonly punctuationStyle: VerticalPunctuationStyle;
  readonly poetryAlign?: 'top' | 'center';
}

export type BodyLayoutConfig = HorizontalBodyLayout | GridBodyLayout | VerticalBodyLayout;

export type PaginationStrategy = 'greedy' | 'paragraph' | 'stanza';

export interface PaginationConfig {
  readonly strategy: PaginationStrategy;
  readonly minOrphanLines: number;
  readonly minWidowLines: number;
}

export type PageNumberFormat = 'current' | 'current-total';
export type PageNumberNumeral = 'arabic' | 'roman' | 'chinese';

export interface PageNumberSpec {
  readonly enabled: boolean;
  /** Whether to show only current page or current + total */
  readonly format: PageNumberFormat;
  /** Numeral system (defaults to 'arabic') */
  readonly numeral?: PageNumberNumeral;
  /**
   * Optional display template supporting `{current}` and `{total}` placeholders.
   * Defaults when omitted:
   * - arabic / roman: `"{current}"` (current) or `"{current} / {total}"` (current-total)
   * - chinese: `"{current}"` (current) or `"第{current}页，共{total}页"` (current-total)
   */
  readonly pattern?: string;
  readonly align: 'left' | 'center' | 'right';
  readonly offsetY: number;
  readonly style: TextRenderStyle;
}

/**
 * Per-aspect-ratio geometry layout: strictly contains dimensions, positions, curves,
 * foreground image placements, and optional ratio-specific geometric overrides.
 */
export interface AspectRatioLayoutSpec {
  readonly padding: Padding;
  readonly bodyBounds: Rect;
  readonly title?: AspectTitleLayout;
  /** Optional per-ratio custom Rect overriding top-level paperPattern.region */
  readonly paperPatternRegion?: Rect;
  /** Optional per-ratio explicit grid rows/cols overriding auto-fit / top-level defaults */
  readonly gridDimensions?: GridDimensions;
  readonly foregroundImages: readonly ForegroundImageSpec[];
  readonly footerHeight: number;
}

export interface TemplateSchema {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly author?: string;
  readonly tags?: readonly string[];
  readonly supportedAspectRatios: readonly AspectRatioId[];
  readonly defaultAspectRatio: AspectRatioId;
  readonly fonts: TemplateFontsConfig;
  readonly background: BackgroundSpec;
  /** Template-wide title visual style (required if any ratio defines layouts[ratio].title) */
  readonly titleStyle?: TemplateTitleStyle;
  /** Template-wide notebook paper pattern visual style (disallowed in grid mode) */
  readonly paperPattern?: PaperPatternSpec;
  readonly bodyStyle: TextRenderStyle;
  readonly bodyLayout: BodyLayoutConfig;
  readonly pagination: PaginationConfig;
  readonly pageNumber?: PageNumberSpec;
  readonly layouts: Partial<Record<AspectRatioId, AspectRatioLayoutSpec>>;
}
