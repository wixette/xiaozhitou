// SPDX-License-Identifier: Apache-2.0

import { type AspectRatioId, getCanvasPreset, isAspectRatioId } from '../presets/canvas.js';
import type {
  AspectRatioLayoutSpec,
  BodyLayoutConfig,
  ForegroundImageSpec,
  GridBodyLayout,
  GridDimensions,
  PaperPatternSpec,
  Rect,
  TemplateSchema,
  TemplateTitleStyle,
  TextRenderStyle,
} from './template.js';

export interface ValidationIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly ValidationIssue[] };

const VALID_WEIGHTS = new Set([400, 500, 600, 700]);
const VALID_PAGINATION_STRATEGIES = new Set(['greedy', 'paragraph', 'stanza']);
const VALID_INTERACTIONS = new Set(['wrap', 'skip', 'overlay']);
const VALID_PAGE_SCOPES = new Set(['first', 'middle', 'last', 'all']);
const VALID_VERTICAL_ENGLISH = new Set(['sideways', 'tate-chu-yoko', 'upright']);
const VALID_VERTICAL_PUNCT = new Set(['mainland', 'traditional-center']);
const VALID_IMAGE_FITS = new Set(['contain', 'cover', 'fill']);
const VALID_IMAGE_POSITIONS = new Set(['center', 'top', 'bottom', 'left', 'right']);
const VALID_PATTERN_LINE_STYLES = new Set(['solid', 'dashed']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isValidPaddingObject(value: unknown): boolean {
  return (
    isRecord(value) &&
    isNonNegativeNumber(value.top) &&
    isNonNegativeNumber(value.right) &&
    isNonNegativeNumber(value.bottom) &&
    isNonNegativeNumber(value.left)
  );
}

/**
 * Resolves the effective manuscript grid (rows, cols) for a given aspect ratio layout:
 * prefers per-ratio gridDimensions, then top-level bodyLayout.rows/cols, then auto-fit from bodyBounds.
 */
export function resolveGridDimensions(
  gridLayout: GridBodyLayout,
  bodyBounds: Rect,
  perRatioOverride?: GridDimensions,
): GridDimensions {
  const autoCols = Math.max(1, Math.floor(bodyBounds.width / gridLayout.cellWidth));
  const autoRows = Math.max(
    1,
    Math.floor(
      (bodyBounds.height + gridLayout.rowGap) / (gridLayout.cellHeight + gridLayout.rowGap),
    ),
  );
  return {
    rows: perRatioOverride?.rows ?? gridLayout.rows ?? autoRows,
    cols: perRatioOverride?.cols ?? gridLayout.cols ?? autoCols,
  };
}

function validateRect(
  rect: unknown,
  path: string,
  canvasWidth: number,
  canvasHeight: number,
  errors: ValidationIssue[],
): rect is Rect {
  if (!isRecord(rect)) {
    errors.push({ path, code: 'INVALID_RECT', message: 'Rect must be an object.' });
    return false;
  }

  const { x, y, width, height } = rect;
  if (
    !isNonNegativeNumber(x) ||
    !isNonNegativeNumber(y) ||
    !isPositiveNumber(width) ||
    !isPositiveNumber(height)
  ) {
    errors.push({
      path,
      code: 'INVALID_RECT_DIMENSIONS',
      message: 'Rect requires non-negative x/y and positive width/height.',
    });
    return false;
  }

  if (x + width > canvasWidth + 0.001 || y + height > canvasHeight + 0.001) {
    errors.push({
      path,
      code: 'RECT_OUT_OF_BOUNDS',
      message: `Rect (${x}, ${y}, ${width}x${height}) exceeds logical canvas (${canvasWidth}x${canvasHeight}).`,
    });
    return false;
  }

  return true;
}

function validateTextStyle(
  style: unknown,
  path: string,
  declaredCjk: ReadonlySet<string>,
  declaredLatin: ReadonlySet<string>,
  errors: ValidationIssue[],
): style is TextRenderStyle {
  if (!isRecord(style)) {
    errors.push({ path, code: 'INVALID_TEXT_STYLE', message: 'Text style must be an object.' });
    return false;
  }

  if (!isPositiveNumber(style.fontSize)) {
    errors.push({
      path: `${path}.fontSize`,
      code: 'INVALID_FONT_SIZE',
      message: 'fontSize must be a positive number.',
    });
  }

  if (!isPositiveNumber(style.lineHeight)) {
    errors.push({
      path: `${path}.lineHeight`,
      code: 'INVALID_LINE_HEIGHT',
      message: 'lineHeight must be a positive number.',
    });
  }

  if (typeof style.fontWeight !== 'number' || !VALID_WEIGHTS.has(style.fontWeight)) {
    errors.push({
      path: `${path}.fontWeight`,
      code: 'INVALID_FONT_WEIGHT',
      message: 'fontWeight must be one of 400, 500, 600, 700.',
    });
  }

  if (style.fontStyle !== 'normal' && style.fontStyle !== 'italic') {
    errors.push({
      path: `${path}.fontStyle`,
      code: 'INVALID_FONT_STYLE',
      message: 'fontStyle must be "normal" or "italic".',
    });
  }

  if (!isNonEmptyString(style.fill)) {
    errors.push({
      path: `${path}.fill`,
      code: 'INVALID_FILL',
      message: 'fill color must be a non-empty string.',
    });
  }

  if (style.stroke !== undefined) {
    if (
      !isRecord(style.stroke) ||
      !isNonEmptyString(style.stroke.color) ||
      !isPositiveNumber(style.stroke.width)
    ) {
      errors.push({
        path: `${path}.stroke`,
        code: 'INVALID_STROKE',
        message: 'stroke must define non-empty color and positive width.',
      });
    }
  }

  if (!isNonEmptyString(style.cjkFontId) || !declaredCjk.has(style.cjkFontId)) {
    errors.push({
      path: `${path}.cjkFontId`,
      code: 'UNDECLARED_CJK_FONT',
      message: `cjkFontId "${String(style.cjkFontId)}" is not declared in template.fonts.cjk.`,
    });
  }

  if (!isNonEmptyString(style.latinFontId) || !declaredLatin.has(style.latinFontId)) {
    errors.push({
      path: `${path}.latinFontId`,
      code: 'UNDECLARED_LATIN_FONT',
      message: `latinFontId "${String(style.latinFontId)}" is not declared in template.fonts.latin.`,
    });
  }

  return true;
}

function validatePaperPattern(
  spec: unknown,
  path: string,
  bodyLayout: BodyLayoutConfig | undefined,
  errors: ValidationIssue[],
): spec is PaperPatternSpec {
  if (bodyLayout?.mode === 'grid') {
    errors.push({
      path,
      code: 'PAPER_PATTERN_IN_GRID_MODE',
      message:
        'paperPattern is not allowed when bodyLayout.mode is "grid" (manuscript grid draws its own dynamic grid lines; ADR-003).',
    });
    return false;
  }

  if (!isRecord(spec)) {
    errors.push({
      path,
      code: 'INVALID_PAPER_PATTERN',
      message: 'paperPattern must be an object.',
    });
    return false;
  }

  if (spec.region !== 'body' && spec.region !== 'canvas') {
    errors.push({
      path: `${path}.region`,
      code: 'INVALID_PATTERN_REGION',
      message:
        'Top-level paperPattern.region must be "body" or "canvas" (use layouts[ratio].paperPatternRegion for per-ratio custom Rect).',
    });
  }

  if (spec.avoidForegroundImages !== undefined && typeof spec.avoidForegroundImages !== 'boolean') {
    errors.push({
      path: `${path}.avoidForegroundImages`,
      code: 'INVALID_PATTERN_AVOID_IMAGES',
      message: 'avoidForegroundImages must be a boolean when provided.',
    });
  }

  const pattern = spec.pattern;
  const patternPath = `${path}.pattern`;
  if (!isRecord(pattern)) {
    errors.push({
      path: patternPath,
      code: 'INVALID_PATTERN_KIND',
      message: 'paperPattern.pattern must be an object.',
    });
    return false;
  }

  const validateLineStyle = (val: unknown) => {
    if (val !== undefined && (typeof val !== 'string' || !VALID_PATTERN_LINE_STYLES.has(val))) {
      errors.push({
        path: `${patternPath}.lineStyle`,
        code: 'INVALID_PATTERN_LINE_STYLE',
        message: 'lineStyle must be "solid" or "dashed".',
      });
    }
  };

  if (pattern.type === 'ruled-horizontal') {
    if (!isPositiveNumber(pattern.spacing)) {
      errors.push({
        path: `${patternPath}.spacing`,
        code: 'INVALID_PATTERN_SPACING',
        message: 'ruled-horizontal spacing must be a positive number.',
      });
    }
    if (
      pattern.offsetY !== undefined &&
      (typeof pattern.offsetY !== 'number' || !Number.isFinite(pattern.offsetY))
    ) {
      errors.push({
        path: `${patternPath}.offsetY`,
        code: 'INVALID_PATTERN_OFFSET',
        message: 'ruled-horizontal offsetY must be a finite number.',
      });
    }
    if (!isNonEmptyString(pattern.color)) {
      errors.push({
        path: `${patternPath}.color`,
        code: 'INVALID_PATTERN_COLOR',
        message: 'pattern color must be a non-empty string.',
      });
    }
    if (!isPositiveNumber(pattern.lineWidth)) {
      errors.push({
        path: `${patternPath}.lineWidth`,
        code: 'INVALID_PATTERN_LINE_WIDTH',
        message: 'pattern lineWidth must be a positive number.',
      });
    }
    validateLineStyle(pattern.lineStyle);
  } else if (pattern.type === 'ruled-vertical') {
    if (!isPositiveNumber(pattern.spacing)) {
      errors.push({
        path: `${patternPath}.spacing`,
        code: 'INVALID_PATTERN_SPACING',
        message: 'ruled-vertical spacing must be a positive number.',
      });
    }
    if (
      pattern.offsetX !== undefined &&
      (typeof pattern.offsetX !== 'number' || !Number.isFinite(pattern.offsetX))
    ) {
      errors.push({
        path: `${patternPath}.offsetX`,
        code: 'INVALID_PATTERN_OFFSET',
        message: 'ruled-vertical offsetX must be a finite number.',
      });
    }
    if (!isNonEmptyString(pattern.color)) {
      errors.push({
        path: `${patternPath}.color`,
        code: 'INVALID_PATTERN_COLOR',
        message: 'pattern color must be a non-empty string.',
      });
    }
    if (!isPositiveNumber(pattern.lineWidth)) {
      errors.push({
        path: `${patternPath}.lineWidth`,
        code: 'INVALID_PATTERN_LINE_WIDTH',
        message: 'pattern lineWidth must be a positive number.',
      });
    }
    validateLineStyle(pattern.lineStyle);
  } else if (pattern.type === 'square-grid') {
    if (!isPositiveNumber(pattern.cellSize)) {
      errors.push({
        path: `${patternPath}.cellSize`,
        code: 'INVALID_PATTERN_CELL_SIZE',
        message: 'square-grid cellSize must be a positive number.',
      });
    }
    if (!isNonEmptyString(pattern.color)) {
      errors.push({
        path: `${patternPath}.color`,
        code: 'INVALID_PATTERN_COLOR',
        message: 'pattern color must be a non-empty string.',
      });
    }
    if (!isPositiveNumber(pattern.lineWidth)) {
      errors.push({
        path: `${patternPath}.lineWidth`,
        code: 'INVALID_PATTERN_LINE_WIDTH',
        message: 'pattern lineWidth must be a positive number.',
      });
    }
    validateLineStyle(pattern.lineStyle);
  } else if (pattern.type === 'dot-grid') {
    if (!isPositiveNumber(pattern.cellSize)) {
      errors.push({
        path: `${patternPath}.cellSize`,
        code: 'INVALID_PATTERN_CELL_SIZE',
        message: 'dot-grid cellSize must be a positive number.',
      });
    }
    if (
      !isPositiveNumber(pattern.dotRadius) ||
      (isPositiveNumber(pattern.cellSize) && pattern.dotRadius >= pattern.cellSize / 2)
    ) {
      errors.push({
        path: `${patternPath}.dotRadius`,
        code: 'INVALID_PATTERN_DOT_RADIUS',
        message: 'dot-grid dotRadius must be positive and smaller than cellSize / 2.',
      });
    }
    if (!isNonEmptyString(pattern.color)) {
      errors.push({
        path: `${patternPath}.color`,
        code: 'INVALID_PATTERN_COLOR',
        message: 'pattern color must be a non-empty string.',
      });
    }
  } else {
    errors.push({
      path: `${patternPath}.type`,
      code: 'INVALID_PATTERN_TYPE',
      message: 'pattern.type must be ruled-horizontal, ruled-vertical, square-grid, or dot-grid.',
    });
  }

  return true;
}

function validateForegroundImage(
  img: unknown,
  path: string,
  bodyLayout: BodyLayoutConfig,
  bodyBounds: Rect | undefined,
  effectiveGridDims: GridDimensions | undefined,
  canvasWidth: number,
  canvasHeight: number,
  errors: ValidationIssue[],
): img is ForegroundImageSpec {
  if (!isRecord(img)) {
    errors.push({
      path,
      code: 'INVALID_FOREGROUND_IMAGE',
      message: 'Foreground image entry must be an object.',
    });
    return false;
  }

  if (!isNonEmptyString(img.id)) {
    errors.push({
      path: `${path}.id`,
      code: 'INVALID_IMAGE_ID',
      message: 'Foreground image id must be a non-empty string.',
    });
  }

  if (!isRecord(img.source)) {
    errors.push({
      path: `${path}.source`,
      code: 'INVALID_IMAGE_SOURCE',
      message: 'Foreground image source must be an object.',
    });
  } else if (img.source.type === 'single') {
    if (!isNonEmptyString(img.source.src)) {
      errors.push({
        path: `${path}.source.src`,
        code: 'INVALID_IMAGE_SRC',
        message: 'Single image source requires a non-empty src.',
      });
    }
  } else if (img.source.type === 'pool') {
    if (
      !Array.isArray(img.source.srcs) ||
      img.source.srcs.length === 0 ||
      !img.source.srcs.every(isNonEmptyString)
    ) {
      errors.push({
        path: `${path}.source.srcs`,
        code: 'INVALID_IMAGE_POOL',
        message: 'Pool image source requires a non-empty array of non-empty strings.',
      });
    }
  } else {
    errors.push({
      path: `${path}.source.type`,
      code: 'INVALID_IMAGE_SOURCE_TYPE',
      message: 'source.type must be "single" or "pool".',
    });
  }

  if (typeof img.pageScope !== 'string' || !VALID_PAGE_SCOPES.has(img.pageScope)) {
    errors.push({
      path: `${path}.pageScope`,
      code: 'INVALID_PAGE_SCOPE',
      message: 'pageScope must be one of first, middle, last, all.',
    });
  }

  const rectValid = validateRect(
    img.renderRect,
    `${path}.renderRect`,
    canvasWidth,
    canvasHeight,
    errors,
  );

  if (img.fit !== undefined && (typeof img.fit !== 'string' || !VALID_IMAGE_FITS.has(img.fit))) {
    errors.push({
      path: `${path}.fit`,
      code: 'INVALID_IMAGE_FIT',
      message: 'fit must be one of contain, cover, fill.',
    });
  }

  if (
    img.objectPosition !== undefined &&
    (typeof img.objectPosition !== 'string' || !VALID_IMAGE_POSITIONS.has(img.objectPosition))
  ) {
    errors.push({
      path: `${path}.objectPosition`,
      code: 'INVALID_IMAGE_POSITION',
      message: 'objectPosition must be one of center, top, bottom, left, right.',
    });
  }

  if (img.borderRadius !== undefined && !isNonNegativeNumber(img.borderRadius)) {
    errors.push({
      path: `${path}.borderRadius`,
      code: 'INVALID_BORDER_RADIUS',
      message: 'borderRadius must be a non-negative finite number.',
    });
  }

  if (
    img.margin !== undefined &&
    !isNonNegativeNumber(img.margin) &&
    !isValidPaddingObject(img.margin)
  ) {
    errors.push({
      path: `${path}.margin`,
      code: 'INVALID_IMAGE_MARGIN',
      message: 'margin must be a non-negative number or { top, right, bottom, left } object.',
    });
  }

  if (typeof img.interaction !== 'string' || !VALID_INTERACTIONS.has(img.interaction)) {
    errors.push({
      path: `${path}.interaction`,
      code: 'INVALID_INTERACTION',
      message: 'interaction must be one of wrap, skip, overlay.',
    });
    return false;
  }

  // ADR-003: Orthogonal mode constraint — wrap is only permitted in horizontal mode.
  if (img.interaction === 'wrap' && bodyLayout.mode !== 'horizontal') {
    errors.push({
      path: `${path}.interaction`,
      code: 'UNSUPPORTED_MODE_INTERACTION',
      message: `Foreground image interaction "wrap" is not allowed in "${bodyLayout.mode}" mode (ADR-003).`,
    });
  }

  // ADR-004: Single-side wrap only — must declare wrapSide and touch/hug the declared side of bodyBounds.
  if (img.interaction === 'wrap' && bodyLayout.mode === 'horizontal') {
    if (img.wrapSide !== 'left' && img.wrapSide !== 'right') {
      errors.push({
        path: `${path}.wrapSide`,
        code: 'MISSING_WRAP_SIDE',
        message: 'Horizontal wrap images must specify wrapSide ("left" or "right") (ADR-004).',
      });
    } else if (rectValid && bodyBounds) {
      const rect = img.renderRect as Rect;
      const leftGap = rect.x - bodyBounds.x;
      const rightGap = bodyBounds.x + bodyBounds.width - (rect.x + rect.width);
      const maxAnchoredInset = bodyBounds.width * 0.1;

      if (img.wrapSide === 'left' && leftGap > maxAnchoredInset) {
        errors.push({
          path: `${path}.renderRect`,
          code: 'WRAP_NOT_SINGLE_SIDE',
          message:
            'Left-wrapped image is inset too far from body left edge and would split lines into two columns (ADR-004).',
        });
      }
      if (img.wrapSide === 'right' && rightGap > maxAnchoredInset) {
        errors.push({
          path: `${path}.renderRect`,
          code: 'WRAP_NOT_SINGLE_SIDE',
          message:
            'Right-wrapped image is inset too far from body right edge and would split lines into two columns (ADR-004).',
        });
      }
    }
  }

  if (img.gridCutout !== undefined) {
    if (bodyLayout.mode !== 'grid') {
      errors.push({
        path: `${path}.gridCutout`,
        code: 'GRID_CUTOUT_IN_NON_GRID_MODE',
        message: 'gridCutout is only valid when bodyLayout.mode is "grid".',
      });
    } else if (
      !effectiveGridDims ||
      !isRecord(img.gridCutout) ||
      !Number.isInteger(img.gridCutout.row) ||
      !Number.isInteger(img.gridCutout.col) ||
      !Number.isInteger(img.gridCutout.rowSpan) ||
      !Number.isInteger(img.gridCutout.colSpan) ||
      (img.gridCutout.row as number) < 0 ||
      (img.gridCutout.col as number) < 0 ||
      (img.gridCutout.rowSpan as number) <= 0 ||
      (img.gridCutout.colSpan as number) <= 0 ||
      (img.gridCutout.row as number) + (img.gridCutout.rowSpan as number) >
        effectiveGridDims.rows ||
      (img.gridCutout.col as number) + (img.gridCutout.colSpan as number) > effectiveGridDims.cols
    ) {
      errors.push({
        path: `${path}.gridCutout`,
        code: 'INVALID_GRID_CUTOUT',
        message: 'gridCutout must be integer cell coordinates within effective grid rows and cols.',
      });
    }
  }

  return true;
}

function validateAspectLayout(
  ratio: AspectRatioId,
  layout: unknown,
  bodyLayout: BodyLayoutConfig,
  titleStyle: TemplateTitleStyle | undefined,
  hasTopLevelPaperPattern: boolean,
  errors: ValidationIssue[],
): layout is AspectRatioLayoutSpec {
  const path = `layouts["${ratio}"]`;
  if (!isRecord(layout)) {
    errors.push({
      path,
      code: 'MISSING_ASPECT_LAYOUT',
      message: `Layout configuration is required for supported aspect ratio "${ratio}".`,
    });
    return false;
  }

  const preset = getCanvasPreset(ratio);
  const { width: canvasWidth, height: canvasHeight } = preset.logical;

  if (!isValidPaddingObject(layout.padding)) {
    errors.push({
      path: `${path}.padding`,
      code: 'INVALID_PADDING',
      message: 'padding requires non-negative top/right/bottom/left numbers.',
    });
  }

  const bodyBoundsValid = validateRect(
    layout.bodyBounds,
    `${path}.bodyBounds`,
    canvasWidth,
    canvasHeight,
    errors,
  );

  if (!isNonNegativeNumber(layout.footerHeight) || layout.footerHeight >= canvasHeight) {
    errors.push({
      path: `${path}.footerHeight`,
      code: 'INVALID_FOOTER_HEIGHT',
      message: 'footerHeight must be a non-negative number smaller than canvas height.',
    });
  }

  // Optional per-ratio paperPatternRegion override
  if (layout.paperPatternRegion !== undefined) {
    if (!hasTopLevelPaperPattern) {
      errors.push({
        path: `${path}.paperPatternRegion`,
        code: 'ORPHAN_PATTERN_REGION',
        message: 'paperPatternRegion requires top-level template.paperPattern to be defined.',
      });
    } else {
      validateRect(
        layout.paperPatternRegion,
        `${path}.paperPatternRegion`,
        canvasWidth,
        canvasHeight,
        errors,
      );
    }
  }

  // Optional per-ratio gridDimensions override
  let perRatioGridDims: GridDimensions | undefined;
  if (layout.gridDimensions !== undefined) {
    if (bodyLayout.mode !== 'grid') {
      errors.push({
        path: `${path}.gridDimensions`,
        code: 'GRID_DIMENSIONS_IN_NON_GRID_MODE',
        message: 'gridDimensions is only valid when bodyLayout.mode is "grid".',
      });
    } else if (
      !isRecord(layout.gridDimensions) ||
      !Number.isInteger(layout.gridDimensions.rows) ||
      (layout.gridDimensions.rows as number) < 1 ||
      !Number.isInteger(layout.gridDimensions.cols) ||
      (layout.gridDimensions.cols as number) < 1
    ) {
      errors.push({
        path: `${path}.gridDimensions`,
        code: 'INVALID_GRID_DIMENSIONS',
        message: 'gridDimensions requires positive integer rows and cols.',
      });
    } else {
      perRatioGridDims = {
        rows: layout.gridDimensions.rows as number,
        cols: layout.gridDimensions.cols as number,
      };
    }
  }

  // Per-ratio title geometry (visual style comes from top-level titleStyle)
  if (layout.title !== undefined) {
    const titlePath = `${path}.title`;
    if (!titleStyle) {
      errors.push({
        path: titlePath,
        code: 'MISSING_TOP_LEVEL_TITLE_STYLE',
        message:
          'layouts[ratio].title requires top-level template.titleStyle to define visual style.',
      });
    }
    if (!isRecord(layout.title)) {
      errors.push({ path: titlePath, code: 'INVALID_TITLE', message: 'title must be an object.' });
    } else {
      validateRect(layout.title.bounds, `${titlePath}.bounds`, canvasWidth, canvasHeight, errors);

      if (layout.title.fontSize !== undefined && !isPositiveNumber(layout.title.fontSize)) {
        errors.push({
          path: `${titlePath}.fontSize`,
          code: 'INVALID_FONT_SIZE',
          message: 'title.fontSize override must be a positive number.',
        });
      }

      if (layout.title.lineHeight !== undefined && !isPositiveNumber(layout.title.lineHeight)) {
        errors.push({
          path: `${titlePath}.lineHeight`,
          code: 'INVALID_LINE_HEIGHT',
          message: 'title.lineHeight override must be a positive number.',
        });
      }

      const effectiveTitleFontSize = isPositiveNumber(layout.title.fontSize)
        ? layout.title.fontSize
        : titleStyle?.style.fontSize;

      if (layout.title.curve !== undefined) {
        const curvePath = `${titlePath}.curve`;
        if (!isRecord(layout.title.curve)) {
          errors.push({
            path: curvePath,
            code: 'INVALID_CURVE_CONFIG',
            message: 'title.curve must be an object.',
          });
        } else {
          if (
            !isNonEmptyString(layout.title.curve.path) ||
            !/^\s*[Mm]\s*-?\d/.test(layout.title.curve.path)
          ) {
            errors.push({
              path: `${curvePath}.path`,
              code: 'INVALID_SVG_PATH',
              message: 'title.curve.path must be a valid SVG path string starting with M/m.',
            });
          }
          if (
            !isPositiveNumber(layout.title.curve.minFontSize) ||
            (isPositiveNumber(effectiveTitleFontSize) &&
              layout.title.curve.minFontSize > effectiveTitleFontSize)
          ) {
            errors.push({
              path: `${curvePath}.minFontSize`,
              code: 'INVALID_CURVE_MIN_FONT_SIZE',
              message: 'title.curve.minFontSize must be positive and <= effective title fontSize.',
            });
          }
          if (typeof layout.title.curve.fallbackToStraight !== 'boolean') {
            errors.push({
              path: `${curvePath}.fallbackToStraight`,
              code: 'INVALID_CURVE_FALLBACK',
              message: 'title.curve.fallbackToStraight must be a boolean.',
            });
          }
        }
      }
    }
  }

  const effectiveGridDims =
    bodyLayout.mode === 'grid' && bodyBoundsValid && isPositiveNumber(bodyLayout.cellWidth)
      ? resolveGridDimensions(bodyLayout, layout.bodyBounds as Rect, perRatioGridDims)
      : undefined;

  if (!Array.isArray(layout.foregroundImages)) {
    errors.push({
      path: `${path}.foregroundImages`,
      code: 'INVALID_FOREGROUND_IMAGES',
      message: 'foregroundImages must be an array.',
    });
  } else {
    const seenIds = new Set<string>();
    const validBounds = bodyBoundsValid ? (layout.bodyBounds as Rect) : undefined;
    layout.foregroundImages.forEach((img, index) => {
      validateForegroundImage(
        img,
        `${path}.foregroundImages[${index}]`,
        bodyLayout,
        validBounds,
        effectiveGridDims,
        canvasWidth,
        canvasHeight,
        errors,
      );
      if (isRecord(img) && isNonEmptyString(img.id)) {
        if (seenIds.has(img.id)) {
          errors.push({
            path: `${path}.foregroundImages[${index}].id`,
            code: 'DUPLICATE_IMAGE_ID',
            message: `Duplicate foreground image id "${img.id}" within ratio "${ratio}".`,
          });
        }
        seenIds.add(img.id);
      }
    });
  }

  return true;
}

export function validateTemplateSchema(input: unknown): ValidationResult<TemplateSchema> {
  const errors: ValidationIssue[] = [];

  if (!isRecord(input)) {
    return {
      ok: false,
      errors: [{ path: '$', code: 'INVALID_ROOT', message: 'Template must be an object.' }],
    };
  }

  if (input.schemaVersion !== 1) {
    errors.push({
      path: 'schemaVersion',
      code: 'UNSUPPORTED_SCHEMA_VERSION',
      message: 'schemaVersion must be 1.',
    });
  }

  if (!isNonEmptyString(input.id)) {
    errors.push({ path: 'id', code: 'INVALID_ID', message: 'id must be a non-empty string.' });
  }

  if (!isNonEmptyString(input.name)) {
    errors.push({
      path: 'name',
      code: 'INVALID_NAME',
      message: 'name must be a non-empty string.',
    });
  }

  if (!isNonEmptyString(input.description)) {
    errors.push({
      path: 'description',
      code: 'INVALID_DESCRIPTION',
      message: 'description must be a non-empty string.',
    });
  }

  // Supported aspect ratios (ADR-008)
  const validRatios: AspectRatioId[] = [];
  if (!Array.isArray(input.supportedAspectRatios) || input.supportedAspectRatios.length === 0) {
    errors.push({
      path: 'supportedAspectRatios',
      code: 'EMPTY_ASPECT_RATIOS',
      message: 'supportedAspectRatios must be a non-empty subset of the 5 preset ratios.',
    });
  } else {
    const seen = new Set<string>();
    input.supportedAspectRatios.forEach((ratio, idx) => {
      if (!isAspectRatioId(ratio)) {
        errors.push({
          path: `supportedAspectRatios[${idx}]`,
          code: 'UNKNOWN_ASPECT_RATIO',
          message: `Unsupported aspect ratio "${String(ratio)}".`,
        });
      } else if (seen.has(ratio)) {
        errors.push({
          path: `supportedAspectRatios[${idx}]`,
          code: 'DUPLICATE_ASPECT_RATIO',
          message: `Duplicate aspect ratio "${ratio}".`,
        });
      } else {
        seen.add(ratio);
        validRatios.push(ratio);
      }
    });
  }

  if (
    !isAspectRatioId(input.defaultAspectRatio) ||
    !validRatios.includes(input.defaultAspectRatio)
  ) {
    errors.push({
      path: 'defaultAspectRatio',
      code: 'INVALID_DEFAULT_ASPECT_RATIO',
      message: 'defaultAspectRatio must be included in supportedAspectRatios.',
    });
  }

  // Fonts: 1~2 CJK + 1~2 Latin
  const declaredCjk = new Set<string>();
  const declaredLatin = new Set<string>();
  if (!isRecord(input.fonts)) {
    errors.push({ path: 'fonts', code: 'INVALID_FONTS', message: 'fonts must be an object.' });
  } else {
    if (
      !Array.isArray(input.fonts.cjk) ||
      input.fonts.cjk.length < 1 ||
      input.fonts.cjk.length > 2 ||
      !input.fonts.cjk.every(isNonEmptyString)
    ) {
      errors.push({
        path: 'fonts.cjk',
        code: 'INVALID_CJK_FONT_COUNT',
        message: 'fonts.cjk must contain 1 to 2 non-empty font IDs.',
      });
    } else {
      for (const id of input.fonts.cjk) declaredCjk.add(id);
    }

    if (
      !Array.isArray(input.fonts.latin) ||
      input.fonts.latin.length < 1 ||
      input.fonts.latin.length > 2 ||
      !input.fonts.latin.every(isNonEmptyString)
    ) {
      errors.push({
        path: 'fonts.latin',
        code: 'INVALID_LATIN_FONT_COUNT',
        message: 'fonts.latin must contain 1 to 2 non-empty font IDs.',
      });
    } else {
      for (const id of input.fonts.latin) declaredLatin.add(id);
    }
  }

  // Background
  if (!isRecord(input.background)) {
    errors.push({
      path: 'background',
      code: 'INVALID_BACKGROUND',
      message: 'background must be an object.',
    });
  } else if (input.background.type === 'solid') {
    if (!isNonEmptyString(input.background.color)) {
      errors.push({
        path: 'background.color',
        code: 'INVALID_BACKGROUND_COLOR',
        message: 'Solid background requires a non-empty color.',
      });
    }
  } else if (input.background.type === 'gradient') {
    if (
      typeof input.background.angleDeg !== 'number' ||
      !Number.isFinite(input.background.angleDeg) ||
      !Array.isArray(input.background.stops) ||
      input.background.stops.length < 2
    ) {
      errors.push({
        path: 'background',
        code: 'INVALID_BACKGROUND_GRADIENT',
        message: 'Gradient background requires finite angleDeg and at least 2 color stops.',
      });
    }
  } else if (input.background.type === 'image') {
    if (!isNonEmptyString(input.background.src)) {
      errors.push({
        path: 'background.src',
        code: 'INVALID_BACKGROUND_IMAGE',
        message: 'Image background requires a non-empty src.',
      });
    }
    if (
      input.background.fit !== undefined &&
      (typeof input.background.fit !== 'string' || !VALID_IMAGE_FITS.has(input.background.fit))
    ) {
      errors.push({
        path: 'background.fit',
        code: 'INVALID_IMAGE_FIT',
        message: 'background.fit must be one of contain, cover, fill.',
      });
    }
    if (
      input.background.objectPosition !== undefined &&
      (typeof input.background.objectPosition !== 'string' ||
        !VALID_IMAGE_POSITIONS.has(input.background.objectPosition))
    ) {
      errors.push({
        path: 'background.objectPosition',
        code: 'INVALID_IMAGE_POSITION',
        message: 'background.objectPosition must be one of center, top, bottom, left, right.',
      });
    }
  } else {
    errors.push({
      path: 'background.type',
      code: 'INVALID_BACKGROUND_TYPE',
      message: 'background.type must be solid, gradient, or image.',
    });
  }

  // Optional top-level titleStyle
  let parsedTitleStyle: TemplateTitleStyle | undefined;
  if (input.titleStyle !== undefined) {
    if (!isRecord(input.titleStyle)) {
      errors.push({
        path: 'titleStyle',
        code: 'INVALID_TITLE_STYLE',
        message: 'titleStyle must be an object.',
      });
    } else {
      validateTextStyle(
        input.titleStyle.style,
        'titleStyle.style',
        declaredCjk,
        declaredLatin,
        errors,
      );
      if (
        input.titleStyle.align !== 'left' &&
        input.titleStyle.align !== 'center' &&
        input.titleStyle.align !== 'right'
      ) {
        errors.push({
          path: 'titleStyle.align',
          code: 'INVALID_TITLE_ALIGN',
          message: 'titleStyle.align must be left, center, or right.',
        });
      }
      parsedTitleStyle = input.titleStyle as unknown as TemplateTitleStyle;
    }
  }

  // Body style
  validateTextStyle(input.bodyStyle, 'bodyStyle', declaredCjk, declaredLatin, errors);

  // Body layout (discriminated union — ADR-003)
  let parsedBodyLayout: BodyLayoutConfig | undefined;
  if (!isRecord(input.bodyLayout)) {
    errors.push({
      path: 'bodyLayout',
      code: 'INVALID_BODY_LAYOUT',
      message: 'bodyLayout must be an object.',
    });
  } else if (input.bodyLayout.mode === 'horizontal') {
    if (
      input.bodyLayout.align !== 'left' &&
      input.bodyLayout.align !== 'center' &&
      input.bodyLayout.align !== 'justify'
    ) {
      errors.push({
        path: 'bodyLayout.align',
        code: 'INVALID_HORIZONTAL_ALIGN',
        message: 'Horizontal bodyLayout.align must be left, center, or justify.',
      });
    }
    if (!isNonNegativeNumber(input.bodyLayout.paragraphGap)) {
      errors.push({
        path: 'bodyLayout.paragraphGap',
        code: 'INVALID_PARAGRAPH_GAP',
        message: 'paragraphGap must be a non-negative number.',
      });
    }
    if (
      !isRecord(input.bodyLayout.clreq) ||
      typeof input.bodyLayout.clreq.kinsoku !== 'boolean' ||
      !isNonNegativeNumber(input.bodyLayout.clreq.cjkLatinGapEm) ||
      typeof input.bodyLayout.clreq.punctuationSqueeze !== 'boolean'
    ) {
      errors.push({
        path: 'bodyLayout.clreq',
        code: 'INVALID_CLREQ_CONFIG',
        message:
          'clreq requires boolean kinsoku/punctuationSqueeze and non-negative cjkLatinGapEm.',
      });
    }
    parsedBodyLayout = input.bodyLayout as unknown as BodyLayoutConfig;
  } else if (input.bodyLayout.mode === 'grid') {
    if (
      input.bodyLayout.rows !== undefined &&
      (!Number.isInteger(input.bodyLayout.rows) || (input.bodyLayout.rows as number) < 1)
    ) {
      errors.push({
        path: 'bodyLayout.rows',
        code: 'INVALID_GRID_ROWS',
        message: 'grid rows must be a positive integer when specified.',
      });
    }
    if (
      input.bodyLayout.cols !== undefined &&
      (!Number.isInteger(input.bodyLayout.cols) || (input.bodyLayout.cols as number) < 1)
    ) {
      errors.push({
        path: 'bodyLayout.cols',
        code: 'INVALID_GRID_COLS',
        message: 'grid cols must be a positive integer when specified.',
      });
    }
    if (
      !isPositiveNumber(input.bodyLayout.cellWidth) ||
      !isPositiveNumber(input.bodyLayout.cellHeight)
    ) {
      errors.push({
        path: 'bodyLayout.cellWidth',
        code: 'INVALID_GRID_CELL_SIZE',
        message: 'grid cellWidth and cellHeight must be positive numbers.',
      });
    }
    if (!isNonNegativeNumber(input.bodyLayout.rowGap)) {
      errors.push({
        path: 'bodyLayout.rowGap',
        code: 'INVALID_GRID_ROW_GAP',
        message: 'grid rowGap must be a non-negative number.',
      });
    }
    if (
      input.bodyLayout.firstLineIndentCells !== undefined &&
      (!Number.isInteger(input.bodyLayout.firstLineIndentCells) ||
        (input.bodyLayout.firstLineIndentCells as number) < 0)
    ) {
      errors.push({
        path: 'bodyLayout.firstLineIndentCells',
        code: 'INVALID_GRID_INDENT',
        message: 'grid firstLineIndentCells must be a non-negative integer when specified.',
      });
    }
    if (
      !isRecord(input.bodyLayout.gridBorder) ||
      !isNonEmptyString(input.bodyLayout.gridBorder.color) ||
      !isPositiveNumber(input.bodyLayout.gridBorder.width)
    ) {
      errors.push({
        path: 'bodyLayout.gridBorder',
        code: 'INVALID_GRID_BORDER',
        message: 'gridBorder requires non-empty color and positive width.',
      });
    }
    parsedBodyLayout = input.bodyLayout as unknown as BodyLayoutConfig;
  } else if (input.bodyLayout.mode === 'vertical') {
    if (input.bodyLayout.writingMode !== 'vertical-rl') {
      errors.push({
        path: 'bodyLayout.writingMode',
        code: 'INVALID_WRITING_MODE',
        message: 'Vertical bodyLayout.writingMode must be "vertical-rl".',
      });
    }
    if (!isNonNegativeNumber(input.bodyLayout.columnGap)) {
      errors.push({
        path: 'bodyLayout.columnGap',
        code: 'INVALID_COLUMN_GAP',
        message: 'columnGap must be a non-negative number.',
      });
    }
    if (
      typeof input.bodyLayout.englishOrientation !== 'string' ||
      !VALID_VERTICAL_ENGLISH.has(input.bodyLayout.englishOrientation)
    ) {
      errors.push({
        path: 'bodyLayout.englishOrientation',
        code: 'INVALID_VERTICAL_ENGLISH_ORIENTATION',
        message: 'englishOrientation must be sideways, tate-chu-yoko, or upright.',
      });
    }
    if (
      typeof input.bodyLayout.punctuationStyle !== 'string' ||
      !VALID_VERTICAL_PUNCT.has(input.bodyLayout.punctuationStyle)
    ) {
      errors.push({
        path: 'bodyLayout.punctuationStyle',
        code: 'INVALID_VERTICAL_PUNCT_STYLE',
        message: 'punctuationStyle must be mainland or traditional-center.',
      });
    }
    parsedBodyLayout = input.bodyLayout as unknown as BodyLayoutConfig;
  } else {
    errors.push({
      path: 'bodyLayout.mode',
      code: 'INVALID_BODY_LAYOUT_MODE',
      message: 'bodyLayout.mode must be horizontal, grid, or vertical.',
    });
  }

  // Optional top-level paperPattern (validated after bodyLayout so grid conflict is caught globally)
  const hasTopLevelPaperPattern = input.paperPattern !== undefined;
  if (hasTopLevelPaperPattern) {
    validatePaperPattern(input.paperPattern, 'paperPattern', parsedBodyLayout, errors);
  }

  // Pagination (ADR-006)
  if (!isRecord(input.pagination)) {
    errors.push({
      path: 'pagination',
      code: 'INVALID_PAGINATION',
      message: 'pagination must be an object.',
    });
  } else {
    if (
      typeof input.pagination.strategy !== 'string' ||
      !VALID_PAGINATION_STRATEGIES.has(input.pagination.strategy)
    ) {
      errors.push({
        path: 'pagination.strategy',
        code: 'INVALID_PAGINATION_STRATEGY',
        message: 'pagination.strategy must be greedy, paragraph, or stanza.',
      });
    }
    if (
      !Number.isInteger(input.pagination.minOrphanLines) ||
      (input.pagination.minOrphanLines as number) < 1 ||
      !Number.isInteger(input.pagination.minWidowLines) ||
      (input.pagination.minWidowLines as number) < 1
    ) {
      errors.push({
        path: 'pagination',
        code: 'INVALID_ORPHAN_WIDOW',
        message: 'minOrphanLines and minWidowLines must be integers >= 1.',
      });
    }
  }

  // Optional page number (0 or 1 in footer)
  if (input.pageNumber !== undefined) {
    if (!isRecord(input.pageNumber) || typeof input.pageNumber.enabled !== 'boolean') {
      errors.push({
        path: 'pageNumber',
        code: 'INVALID_PAGE_NUMBER',
        message: 'pageNumber must be an object with boolean enabled.',
      });
    } else if (input.pageNumber.enabled) {
      if (input.pageNumber.format !== 'current' && input.pageNumber.format !== 'current-total') {
        errors.push({
          path: 'pageNumber.format',
          code: 'INVALID_PAGE_NUMBER_FORMAT',
          message: 'pageNumber.format must be "current" or "current-total".',
        });
      }
      if (
        input.pageNumber.numeral !== undefined &&
        input.pageNumber.numeral !== 'arabic' &&
        input.pageNumber.numeral !== 'roman' &&
        input.pageNumber.numeral !== 'chinese'
      ) {
        errors.push({
          path: 'pageNumber.numeral',
          code: 'INVALID_PAGE_NUMBER_NUMERAL',
          message: 'pageNumber.numeral must be "arabic", "roman", or "chinese".',
        });
      }
      if (
        input.pageNumber.pattern !== undefined &&
        (typeof input.pageNumber.pattern !== 'string' ||
          input.pageNumber.pattern.trim().length === 0 ||
          input.pageNumber.pattern.length > 32)
      ) {
        errors.push({
          path: 'pageNumber.pattern',
          code: 'INVALID_PAGE_NUMBER_PATTERN',
          message: 'pageNumber.pattern must be a non-empty string up to 32 characters.',
        });
      }
      validateTextStyle(
        input.pageNumber.style,
        'pageNumber.style',
        declaredCjk,
        declaredLatin,
        errors,
      );
    }
  }

  // Per-ratio geometric layouts
  if (!isRecord(input.layouts)) {
    errors.push({
      path: 'layouts',
      code: 'INVALID_LAYOUTS',
      message: 'layouts must be an object.',
    });
  } else if (parsedBodyLayout) {
    const validSet = new Set<string>(validRatios);
    for (const key of Object.keys(input.layouts)) {
      if (!validSet.has(key)) {
        errors.push({
          path: `layouts["${key}"]`,
          code: 'UNDECLARED_RATIO_LAYOUT',
          message: `Layout provided for ratio "${key}" which is not in supportedAspectRatios.`,
        });
      }
    }

    for (const ratio of validRatios) {
      validateAspectLayout(
        ratio,
        input.layouts[ratio],
        parsedBodyLayout,
        parsedTitleStyle,
        hasTopLevelPaperPattern,
        errors,
      );
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, value: input as unknown as TemplateSchema };
}
