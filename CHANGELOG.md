# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.0.5] - 2027-01-02

### Added
- **Traditional/Chinese Vertical Poetry Layouter (`VerticalLayouter`, ADR-003 & ADR-006)**: Implemented right-to-left vertical column flow (`packages/core/src/layout/vertical-layouter.ts`) aligned to `ruled-vertical` (`烏絲欄`) spacing, continuation-page vertical height reclaim, `poetryAlign: 'top' | 'center'`, whole-column `skip` foreground image avoidance, and stanza-preserving pagination (`stanza` / `paragraph` / `greedy`).
- **Vertical Punctuation Mapping Table (`vertical-punct.ts`)**: Built-in 40-entry vertical punctuation table mapping brackets, quotes, dashes (`——` → `︱︱`), and ellipses (`……` → `︙︙`) to Unicode vertical presentation forms (`U+FE10-FE49`), with automatic 90° clockwise fallback when fonts lack vertical glyphs, regional positioning (`traditional-center` vs `mainland` upper-right), and automatic WebFont shard preloading in `collectTemplateFontRequests`.
- **Vertical English Orientations (ADR-006)**: Supports standard clockwise 90° `sideways` (with whole-word column wrap & ultra-long word splitting), `tate-chu-yoko` (1–4 character short numbers/abbreviations horizontally centered with automatic `scaleX` compression + sideways for long words), and decorative `upright` vertical letter stacking.
- **v0.0.5 Web Studio, Tests & CI Cache**: Enabled `SAMPLE_VERTICAL_POETRY` (`月白诗笺 · 竖排曲线题`) in `apps/web` with interactive English orientation, regional punctuation style, `overlay`/`skip-col`/`none` image, `poetryAlign` controls, and bidirectional vertical poetry sample button; added `vertical-layouter.test.ts`, vertical IR snapshot, expanded Playwright E2E, and `actions/cache@v4` caching for `~/.cache/ms-playwright` in CI & Release workflows.

## [0.0.4] - 2027-01-02

### Added
- **Chinese Manuscript Grid Layouter (`GridLayouter`, ADR-003 & ADR-005)**: Implemented full manuscript paper layout engine (`packages/core/src/layout/grid-layouter.ts`) supporting configurable cell dimensions, double-line `rowGap` borders (`GridLinesCommand` with `lineCap = 'square'`), paragraph `firstLineIndentCells` (e.g., 2-cell 空两格), and bottom-aligned continuation pages reclaiming title height cleanly.
- **English Cross-Cell Continuous Layout**: Measures actual Latin word widths (`CanvasFontMeasurer` in browser / `MockFontMeasurer` in tests) to span `ceil((w + pad) / cellWidth)` consecutive cells, hides interior vertical dividers (`hideInnerLinesForEnglish`), wraps whole words when remaining row cells are insufficient, and cleanly splits ultra-long words exceeding row width without overflowing borders.
- **Punctuation Hanging & Indivisible Double Marks**: Implements ADR-005 right-margin hanging for line-start prohibited closing punctuation (preventing collision with right-side cutouts), avoids stranding opening punctuation at row ends, and renders indivisible 2-cell marks (`——`, `……`) with hidden inner dividers.
- **Integer Grid Block Cutouts & Multi-Page Pagination**: Supports `gridCutout` integer cell carving for foreground stamps/images across `greedy` / `paragraph` / `stanza` strategies, including multi-pass `pageScope: 'last'` resolution so bottom-right seal stamps never collide with text.
- **v0.0.4 Web Studio & Verification Coverage**: Enabled `SAMPLE_MANUSCRIPT_GRID` (`绿格原稿纸 · 手写感`) in `apps/web` with interactive English cross-cell, indent, hanging punctuation, and last-page seal stamp controls plus one-click grid test passage toggle; added `grid-layouter.test.ts`, grid pagination IR snapshot, and Playwright E2E verification of green grid lines, red seal stamp rendering, and `9:16` exports.

## [0.0.3] - 2027-01-02

### Added
- **Single-Side Obstacle Wrapping & Foreground Image Rendering**: Implemented `computeHorizontalLineSlot` and `computeObstacleHorizontalSpan` supporting `rect`, `circle`, and convex `polygon` obstacles with narrow-slot filtering (`minSlotWidth`), `skip` whole-row avoidance (staying phase-locked to `lineHeight` ruled grids), and `overlay` rendering.
- **Variable-Width Line Cursor (`ParagraphLineCursor`)**: Added cloneable variable-width cursors to both `PretextHorizontalBreaker` (`@chenglou/pretext/rich-inline`) and `MeasurerHorizontalBreaker` so horizontal paragraphs flow seamlessly around left/right obstacles across pages under `greedy`, `paragraph`, and `stanza` pagination.
- **CLREQ Publication-Grade Chinese Polish**: Added consecutive full-width CJK punctuation compression (`applyPunctuationSqueeze`), enhanced `justify` inter-character/inter-word slack distribution (`expandJustifiedRuns`), and stricter kinsoku handling including indivisible double marks (`——`, `……`).
- **Original First-Party Sample SVG Assets & Image Preloader**: Added 5 original Apache-2.0 SVG sample assets in `apps/web/public/assets/samples/` (registered in `THIRD_PARTY_LICENSES.md`) and `collectDocumentImageUrls` / `loadImageMap` helpers.
- **Interactive v0.0.3 Web Studio & IR Snapshot Tests**: Added one-click foreground interaction toggles (`wrap` / `wrap-circle` / `skip` / `overlay` / `none`), orthogonal `PageNumberSpec` (`format` × `numeral` + optional `{current}`/`{total}` `pattern`, with Chinese `current-total` naturally defaulting to `第{current}页，共{total}页` and `SAMPLE_NOTEBOOK_RULED` showcasing `第一页，共二页`), and dense punctuation sample toggle in `apps/web`, plus `obstacles.test.ts`, `clreq.test.ts`, `ir-snapshot.test.ts`, and expanded Playwright E2E coverage.

## [0.0.2] - 2027-01-01

### Added
- **Stage 1 Tokenizer**: Native `Intl.Segmenter` CJK/Latin segmentation (`tokenizeText`, `splitIntoScriptRuns`, `splitIntoParagraphs`), punctuation classification (open/close/connect), and blank-line stanza tracking.
- **Stage 2 Curated WebFont Pipeline**: Bundled 4 SIL OFL 1.1 WebFonts (`noto-serif-sc`, `lxgw-wenkai`, `lora`, `inter`) with `unicode-range` `.woff2` subsetting, `ensureFontsLoaded()` explicit Canvas font readiness guard, and cached `CanvasFontMeasurer`.
- **Stage 3 Horizontal Layouter & Deterministic Paginator**: Integrated `@chenglou/pretext` (`@chenglou/pretext/rich-inline`) for browser horizontal mixed-font layout alongside deterministic `MeasurerHorizontalBreaker` for Node tests; implemented all 3 forward pagination strategies (`greedy`, `paragraph`, `stanza`) and 4 footer page number formats (`current`, `current-total`, `roman`, `chinese`).
- **Stage 4 Canvas 2D Renderer & Exporter**: Implemented `renderPageToCanvas` (backgrounds, all 4 vector `PaperPatternSpec` kinds with `even-odd` foreground image clipping, fitted images with `borderRadius`, CJK-safe double-width round stroke text) and serial single-canvas `exportDocumentToBlobs` (`2×` standard & `3×` HD PNG/JPEG/WebP).
- **Interactive MVP Web Studio & Smoke E2E**: Upgraded `apps/web` into a live multi-card typography preview & PNG export studio (preserving the Schema validator tab) and added Playwright Chromium E2E smoke tests in CI.

### Changed
- **TemplateSchema Visual-vs-Geometry Separation**: Hoisted `titleStyle` and `paperPattern` to top-level `TemplateSchema` so visual styling remains 100% consistent across all aspect ratios, while keeping per-ratio geometry (`title.bounds`/`curve`/size override, optional `paperPatternRegion` custom `Rect`, and optional `gridDimensions` rows/cols) cleanly inside `layouts[ratio]`.
- **Ruled Notebook Line-Rhythm & Cutout Consistency**: Aligned blank-line `stanzaGap` to exact `1× lineHeight` (zero vertical drift against horizontal ruled lines across paragraphs/pages) and restricted `paperPattern` foreground cutouts to actually emitted images only.
- **Natural Greedy Pagination Default**: Set `minOrphanLines: 1` and `minWidowLines: 1` across all built-in templates (disabling orphan/widow guards by default for natural handwritten/social-card page filling while keeping the parameters configurable in `PaginationConfig`).

## [0.0.1] - 2027-01-01

### Added
- Baseline documentation: requirements specification (`docs/requirements.md`), technical research & ADR-001 ~ ADR-008 (`docs/tech-stack-and-architecture.md`), and development workflow & milestone roadmap (`docs/development-and-roadmap.md`).
- Monorepo workspace structure separating pure TypeScript core (`packages/core`) from the static web shell (`apps/web`).
- Fixed 5-aspect-ratio `CanvasPreset` system (`3:4`, `4:5`, `1:1`, `9:16`, `4:3`) with `1×` logical coordinates and `2×` (standard) / `3×` (HD) export sizing.
- Declarative `TemplateSchema` v1 contract (including foreground image `fit`/`objectPosition`/`borderRadius`/`margin` and decoupled vector `PaperPatternSpec` for ruled-horizontal, ruled-vertical, square-grid, and dot-grid notebook styles), `PageRenderIR` rendering command model, `FontMeasurer` interface with deterministic `MockFontMeasurer`, and strict runtime `validateTemplateSchema` validator enforcing ADR constraints.
- Unit tests (Vitest with coverage), CLI schema verification script, and minimal static web verification shell.
- Open-source governance files (`NOTICE`, `THIRD_PARTY_LICENSES.md`, PR template), automated dependency license audit, and GitHub Actions CI & Release workflows.
