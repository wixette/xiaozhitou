// SPDX-License-Identifier: Apache-2.0

export type {
  BackgroundCommand,
  DocumentRenderIR,
  GridLinesCommand,
  ImageDrawCommand,
  LineSegment,
  PageRenderIR,
  RenderCommand,
  TextRunCommand,
} from './ir/render.js';
export { MockFontMeasurer, type MockFontMeasurerOptions } from './measurer/mock.js';

export type { FontMeasurer, FontSpec, TextMeasurement } from './measurer/types.js';
export {
  type AspectRatioId,
  CANVAS_ASPECT_RATIOS,
  CANVAS_PRESETS,
  type CanvasPreset,
  type Dimensions,
  EXPORT_SCALES,
  type ExportQuality,
  estimateRgbaBytes,
  getCanvasPreset,
  getExportDimensions,
  isAspectRatioId,
} from './presets/canvas.js';

export type {
  AspectRatioLayoutSpec,
  BackgroundSpec,
  BodyLayoutConfig,
  CurveTitleConfig,
  FontMetadata,
  ForegroundImageSpec,
  ForegroundInteraction,
  GridBodyLayout,
  GridCutout,
  HorizontalBodyLayout,
  ImageSourceSpec,
  ObstacleShape,
  Padding,
  PageNumberSpec,
  PageScope,
  PaginationConfig,
  PaginationStrategy,
  Point,
  Rect,
  TemplateFontsConfig,
  TemplateSchema,
  TextRenderStyle,
  TextStrokeStyle,
  TitleSpec,
  VerticalBodyLayout,
  VerticalEnglishOrientation,
  VerticalPunctuationStyle,
} from './schema/template.js';

export {
  type ValidationIssue,
  type ValidationResult,
  validateTemplateSchema,
} from './schema/validator.js';

export {
  SAMPLE_EDITORIAL_HORIZONTAL,
  SAMPLE_MANUSCRIPT_GRID,
  SAMPLE_TEMPLATES,
  SAMPLE_VERTICAL_POETRY,
} from './templates/samples.js';
