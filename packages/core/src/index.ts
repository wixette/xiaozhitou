// SPDX-License-Identifier: Apache-2.0

export {
  collectTemplateFontRequests,
  ensureFontsLoaded,
  extractUniqueChars,
  type FontFaceSetLike,
  type FontLoadRequest,
} from './fonts/loader.js';
export {
  CURATED_FONTS,
  formatCssFont,
  formatStyleFontForScript,
  resolveFontMetadata,
} from './fonts/registry.js';
export type {
  BackgroundCommand,
  DocumentRenderIR,
  GridLinesCommand,
  ImageDrawCommand,
  LineSegment,
  PageRenderIR,
  PaperPatternCommand,
  RenderCommand,
  TextRunCommand,
} from './ir/render.js';
export {
  applyPunctuationSqueeze,
  expandJustifiedRuns,
  getConsecutivePunctSqueezeEm,
} from './layout/clreq.js';
export {
  buildGridLinesCommand,
  buildGridTextCommands,
  computeEnglishCellSpan,
  type GridBuiltPage,
  type GridLayoutOptions,
  type GridPageGeometry,
  type GridPlacedItem,
  layoutGridPages,
  resolveGridPageGeometry,
} from './layout/grid-layouter.js';
export { MeasurerHorizontalBreaker } from './layout/measurer-breaker.js';
export {
  computeHorizontalLineSlot,
  computeObstacleHorizontalSpan,
  type HorizontalInterval,
  type HorizontalSlot,
  matchesForegroundPageScope,
  normalizeImageMargin,
  resolveForegroundImageSrc,
} from './layout/obstacles.js';
export {
  computePatternClipOutRects,
  formatPageNumber,
  layoutDocument,
  type PaginateOptions,
  paginateParagraphs,
  toChineseNumeral,
} from './layout/paginator.js';
export { canUsePretextInRuntime, PretextHorizontalBreaker } from './layout/pretext-breaker.js';
export type {
  HorizontalBreakOptions,
  HorizontalLineBreaker,
  LaidOutLine,
  LaidOutParagraph,
  LaidOutRun,
  LayoutDocumentInput,
  ParagraphLineCursor,
} from './layout/types.js';
export {
  buildVerticalTextCommands,
  getVerticalColumnMetrics,
  isTateChuYokoCandidate,
  layoutVerticalPages,
  resolveVerticalPageGeometry,
  type VerticalBuiltPage,
  type VerticalLayoutOptions,
  type VerticalPageGeometry,
  type VerticalPlacedItem,
} from './layout/vertical-layouter.js';
export {
  ALL_VERTICAL_PUNCT_CHARS,
  type ResolvedVerticalPunctuation,
  resolveVerticalPunctuation,
  VERTICAL_PUNCTUATION_TABLE,
  type VerticalPunctEntry,
} from './layout/vertical-punct.js';
export { CanvasFontMeasurer, type CanvasMeasureContextLike } from './measurer/canvas.js';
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
export { type RenderCanvasOptions, renderPageToCanvas } from './renderer/canvas2d.js';
export {
  type ExportAdapter,
  type ExportDocumentOptions,
  type ExportedPageBlob,
  type ExportImageFormat,
  exportDocumentToBlobs,
} from './renderer/exporter.js';
export { collectDocumentImageUrls, loadImageMap } from './renderer/images.js';
export type {
  AspectRatioLayoutSpec,
  AspectTitleLayout,
  BackgroundSpec,
  BodyLayoutConfig,
  CurveTitleConfig,
  FontMetadata,
  ForegroundImageSpec,
  ForegroundInteraction,
  GridBodyLayout,
  GridCutout,
  GridDimensions,
  HorizontalBodyLayout,
  ImageFitMode,
  ImagePosition,
  ImageSourceSpec,
  ObstacleShape,
  Padding,
  PageNumberFormat,
  PageNumberNumeral,
  PageNumberSpec,
  PageScope,
  PaginationConfig,
  PaginationStrategy,
  PaperPatternKind,
  PaperPatternSpec,
  PatternLineStyle,
  Point,
  Rect,
  TemplateFontsConfig,
  TemplateSchema,
  TemplateTitleStyle,
  TextRenderStyle,
  TextStrokeStyle,
  VerticalBodyLayout,
  VerticalEnglishOrientation,
  VerticalPunctuationStyle,
} from './schema/template.js';
export {
  resolveGridDimensions,
  type ValidationIssue,
  type ValidationResult,
  validateTemplateSchema,
} from './schema/validator.js';
export {
  SAMPLE_EDITORIAL_HORIZONTAL,
  SAMPLE_MANUSCRIPT_GRID,
  SAMPLE_NOTEBOOK_RULED,
  SAMPLE_TEMPLATES,
  SAMPLE_VERTICAL_POETRY,
} from './templates/samples.js';
export {
  isCjkChar,
  isCjkClosePunct,
  isCjkOpenPunct,
  normalizeNewlines,
  type ScriptRun,
  splitIntoParagraphs,
  splitIntoScriptRuns,
  type TextParagraph,
  type TextScript,
  type TextToken,
  type TokenKind,
  tokenizeText,
} from './tokenizer/segmenter.js';
