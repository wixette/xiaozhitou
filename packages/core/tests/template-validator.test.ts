// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  resolveGridDimensions,
  SAMPLE_EDITORIAL_HORIZONTAL,
  SAMPLE_MANUSCRIPT_GRID,
  SAMPLE_TEMPLATES,
  SAMPLE_VERTICAL_POETRY,
  type TemplateSchema,
  validateTemplateSchema,
} from '../src/index.js';

function clone<T>(value: T): T {
  return structuredClone(value);
}

describe('validateTemplateSchema', () => {
  it('accepts all built-in sample templates', () => {
    for (const template of SAMPLE_TEMPLATES) {
      const result = validateTemplateSchema(template);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.id).toBe(template.id);
      }
    }
  });

  it('accepts right-anchored single-side wrap and image background/pool sources', () => {
    const tpl = clone(SAMPLE_EDITORIAL_HORIZONTAL);
    const layout34 = tpl.layouts['3:4'];
    if (!layout34) throw new Error('expected 3:4 layout');

    const mutated: TemplateSchema = {
      ...tpl,
      background: { type: 'image', src: '/assets/bg.png', fit: 'cover', opacity: 0.9 },
      bodyStyle: {
        ...tpl.bodyStyle,
        stroke: { color: '#FFFFFF', width: 1 },
      },
      layouts: {
        ...tpl.layouts,
        '3:4': {
          ...layout34,
          foregroundImages: [
            {
              id: 'right-side-img',
              source: { type: 'pool', srcs: ['/a.png', '/b.png'] },
              pageScope: 'all',
              // bodyBounds x=40, width=460 -> right edge = 500; image right edge = 500
              renderRect: { x: 356, y: 150, width: 144, height: 160 },
              interaction: 'wrap',
              wrapSide: 'right',
            },
          ],
        },
      },
    };

    const result = validateTemplateSchema(mutated);
    expect(result.ok).toBe(true);
  });

  it('rejects non-object root and unsupported schemaVersion', () => {
    const res1 = validateTemplateSchema(null);
    expect(res1.ok).toBe(false);

    const bad = { ...clone(SAMPLE_EDITORIAL_HORIZONTAL), schemaVersion: 2 };
    const res2 = validateTemplateSchema(bad);
    expect(res2.ok).toBe(false);
    if (!res2.ok) {
      expect(res2.errors.some((e) => e.code === 'UNSUPPORTED_SCHEMA_VERSION')).toBe(true);
    }
  });

  it('enforces ADR-008 preset aspect ratios and matching layouts', () => {
    const bad = {
      ...clone(SAMPLE_EDITORIAL_HORIZONTAL),
      supportedAspectRatios: ['3:4', '16:9', '3:4'],
      defaultAspectRatio: '4:3',
    };
    const res = validateTemplateSchema(bad);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      const codes = res.errors.map((e) => e.code);
      expect(codes).toContain('UNKNOWN_ASPECT_RATIO');
      expect(codes).toContain('DUPLICATE_ASPECT_RATIO');
      expect(codes).toContain('INVALID_DEFAULT_ASPECT_RATIO');
      expect(codes).toContain('UNDECLARED_RATIO_LAYOUT');
    }

    const missingLayout = clone(SAMPLE_EDITORIAL_HORIZONTAL);
    const { '1:1': _removed, ...restLayouts } = missingLayout.layouts;
    const resMissing = validateTemplateSchema({ ...missingLayout, layouts: restLayouts });
    expect(resMissing.ok).toBe(false);
    if (!resMissing.ok) {
      expect(resMissing.errors.some((e) => e.code === 'MISSING_ASPECT_LAYOUT')).toBe(true);
    }
  });

  it('enforces font count (1~2 CJK, 1~2 Latin) and declared font references', () => {
    const bad = {
      ...clone(SAMPLE_EDITORIAL_HORIZONTAL),
      fonts: {
        cjk: ['f1', 'f2', 'f3'],
        latin: [],
      },
      bodyStyle: {
        ...SAMPLE_EDITORIAL_HORIZONTAL.bodyStyle,
        cjkFontId: 'undeclared-cjk',
        latinFontId: 'undeclared-latin',
      },
    };

    const res = validateTemplateSchema(bad);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      const codes = res.errors.map((e) => e.code);
      expect(codes).toContain('INVALID_CJK_FONT_COUNT');
      expect(codes).toContain('INVALID_LATIN_FONT_COUNT');
      expect(codes).toContain('UNDECLARED_CJK_FONT');
      expect(codes).toContain('UNDECLARED_LATIN_FONT');
    }
  });

  it('enforces ADR-003 orthogonal mode constraint (forbids wrap in grid & vertical modes)', () => {
    const badGrid = clone(SAMPLE_MANUSCRIPT_GRID);
    const gridLayout34 = badGrid.layouts['3:4'];
    if (!gridLayout34) throw new Error('expected 3:4 layout');

    const gridRes = validateTemplateSchema({
      ...badGrid,
      layouts: {
        ...badGrid.layouts,
        '3:4': {
          ...gridLayout34,
          foregroundImages: [
            {
              id: 'illegal-grid-wrap',
              source: { type: 'single', src: '/x.png' },
              pageScope: 'first',
              renderRect: { x: 45, y: 120, width: 100, height: 100 },
              interaction: 'wrap',
              wrapSide: 'left',
            },
          ],
        },
      },
    });
    expect(gridRes.ok).toBe(false);
    if (!gridRes.ok) {
      expect(gridRes.errors.some((e) => e.code === 'UNSUPPORTED_MODE_INTERACTION')).toBe(true);
    }

    const badVertical = clone(SAMPLE_VERTICAL_POETRY);
    const vertLayout34 = badVertical.layouts['3:4'];
    if (!vertLayout34) throw new Error('expected 3:4 layout');

    const vertRes = validateTemplateSchema({
      ...badVertical,
      layouts: {
        ...badVertical.layouts,
        '3:4': {
          ...vertLayout34,
          foregroundImages: [
            {
              id: 'illegal-vertical-wrap',
              source: { type: 'single', src: '/x.png' },
              pageScope: 'first',
              renderRect: { x: 48, y: 160, width: 120, height: 120 },
              interaction: 'wrap',
              wrapSide: 'left',
            },
          ],
        },
      },
    });
    expect(vertRes.ok).toBe(false);
    if (!vertRes.ok) {
      expect(vertRes.errors.some((e) => e.code === 'UNSUPPORTED_MODE_INTERACTION')).toBe(true);
    }
  });

  it('enforces ADR-004 single-side wrap (rejects missing wrapSide and centered column-splitting wrap)', () => {
    const tpl = clone(SAMPLE_EDITORIAL_HORIZONTAL);
    const layout34 = tpl.layouts['3:4'];
    if (!layout34) throw new Error('expected 3:4 layout');

    // Centered image inside bodyBounds (x=40..500): placed at x=200, width=140
    const centeredRes = validateTemplateSchema({
      ...tpl,
      layouts: {
        ...tpl.layouts,
        '3:4': {
          ...layout34,
          foregroundImages: [
            {
              id: 'centered-splitter',
              source: { type: 'single', src: '/center.png' },
              pageScope: 'first',
              renderRect: { x: 200, y: 200, width: 140, height: 140 },
              interaction: 'wrap',
              wrapSide: 'left',
            },
          ],
        },
      },
    });
    expect(centeredRes.ok).toBe(false);
    if (!centeredRes.ok) {
      expect(centeredRes.errors.some((e) => e.code === 'WRAP_NOT_SINGLE_SIDE')).toBe(true);
    }

    const missingSideRes = validateTemplateSchema({
      ...tpl,
      layouts: {
        ...tpl.layouts,
        '3:4': {
          ...layout34,
          foregroundImages: [
            {
              id: 'no-side',
              source: { type: 'single', src: '/left.png' },
              pageScope: 'first',
              renderRect: { x: 40, y: 200, width: 120, height: 120 },
              interaction: 'wrap',
            },
          ],
        },
      },
    });
    expect(missingSideRes.ok).toBe(false);
    if (!missingSideRes.ok) {
      expect(missingSideRes.errors.some((e) => e.code === 'MISSING_WRAP_SIDE')).toBe(true);
    }
  });

  it('enforces ADR-006 curved title and pagination rules', () => {
    const badPoetry = clone(SAMPLE_VERTICAL_POETRY);
    const layout34 = badPoetry.layouts['3:4'];
    if (!layout34?.title) throw new Error('expected 3:4 title');

    const res = validateTemplateSchema({
      ...badPoetry,
      pagination: {
        strategy: 'backtrack' as unknown as 'greedy',
        minOrphanLines: 0,
        minWidowLines: 0,
      },
      layouts: {
        ...badPoetry.layouts,
        '3:4': {
          ...layout34,
          title: {
            ...layout34.title,
            curve: {
              path: 'INVALID_PATH',
              minFontSize: 60, // > fontSize 30
              fallbackToStraight: 'yes' as unknown as boolean,
            },
          },
        },
      },
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      const codes = res.errors.map((e) => e.code);
      expect(codes).toContain('INVALID_PAGINATION_STRATEGY');
      expect(codes).toContain('INVALID_ORPHAN_WIDOW');
      expect(codes).toContain('INVALID_SVG_PATH');
      expect(codes).toContain('INVALID_CURVE_MIN_FONT_SIZE');
      expect(codes).toContain('INVALID_CURVE_FALLBACK');
    }
  });

  it('rejects out-of-bounds rects, duplicate image ids and invalid gridCutout', () => {
    const badGrid = clone(SAMPLE_MANUSCRIPT_GRID);
    const layout34 = badGrid.layouts['3:4'];
    if (!layout34) throw new Error('expected 3:4 layout');

    const res = validateTemplateSchema({
      ...badGrid,
      layouts: {
        ...badGrid.layouts,
        '3:4': {
          ...layout34,
          bodyBounds: { x: 45, y: 118, width: 600, height: 510 }, // exceeds 540 width
          foregroundImages: [
            {
              id: 'dup',
              source: { type: 'single', src: '/a.svg' },
              pageScope: 'last',
              renderRect: { x: 400, y: 500, width: 90, height: 90 },
              interaction: 'skip',
              gridCutout: { row: 12, col: 14, rowSpan: 3, colSpan: 3 }, // exceeds 13x15
            },
            {
              id: 'dup',
              source: { type: 'pool', srcs: [] },
              pageScope: 'first',
              renderRect: { x: 50, y: 120, width: 80, height: 80 },
              interaction: 'overlay',
            },
          ],
        },
      },
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      const codes = res.errors.map((e) => e.code);
      expect(codes).toContain('RECT_OUT_OF_BOUNDS');
      expect(codes).toContain('INVALID_GRID_CUTOUT');
      expect(codes).toContain('DUPLICATE_IMAGE_ID');
      expect(codes).toContain('INVALID_IMAGE_POOL');
    }
  });

  it('validates text style, pageNumber, metadata and background variants thoroughly', () => {
    const base = clone(SAMPLE_EDITORIAL_HORIZONTAL);

    const res1 = validateTemplateSchema({
      ...base,
      id: '',
      name: '  ',
      description: '',
      supportedAspectRatios: [],
      fonts: 'invalid',
      background: { type: 'solid', color: '' },
      bodyStyle: {
        fontSize: -1,
        lineHeight: 0,
        fontWeight: 300,
        fontStyle: 'oblique',
        fill: '',
        stroke: { color: '', width: 0 },
        cjkFontId: 'bad',
        latinFontId: 'bad',
      },
      pageNumber: {
        enabled: true,
        format: 'bad-fmt',
        numeral: 'bad-num',
        pattern: '   ',
        style: 'not-an-object',
      },
      layouts: 'not-an-object',
    });
    expect(res1.ok).toBe(false);
    if (!res1.ok) {
      const codes = res1.errors.map((e) => e.code);
      expect(codes).toContain('INVALID_ID');
      expect(codes).toContain('INVALID_NAME');
      expect(codes).toContain('INVALID_DESCRIPTION');
      expect(codes).toContain('EMPTY_ASPECT_RATIOS');
      expect(codes).toContain('INVALID_FONTS');
      expect(codes).toContain('INVALID_BACKGROUND_COLOR');
      expect(codes).toContain('INVALID_FONT_SIZE');
      expect(codes).toContain('INVALID_LINE_HEIGHT');
      expect(codes).toContain('INVALID_FONT_WEIGHT');
      expect(codes).toContain('INVALID_FONT_STYLE');
      expect(codes).toContain('INVALID_FILL');
      expect(codes).toContain('INVALID_STROKE');
      expect(codes).toContain('INVALID_TEXT_STYLE');
      expect(codes).toContain('INVALID_PAGE_NUMBER_FORMAT');
      expect(codes).toContain('INVALID_PAGE_NUMBER_NUMERAL');
      expect(codes).toContain('INVALID_PAGE_NUMBER_PATTERN');
      expect(codes).toContain('INVALID_LAYOUTS');
    }

    const bgGrad = validateTemplateSchema({
      ...base,
      background: { type: 'gradient', angleDeg: Number.NaN, stops: [{ offset: 0, color: '#fff' }] },
      pageNumber: 'bad',
    });
    expect(bgGrad.ok).toBe(false);
    if (!bgGrad.ok) {
      expect(bgGrad.errors.some((e) => e.code === 'INVALID_BACKGROUND_GRADIENT')).toBe(true);
      expect(bgGrad.errors.some((e) => e.code === 'INVALID_PAGE_NUMBER')).toBe(true);
    }

    const bgImg = validateTemplateSchema({
      ...base,
      background: { type: 'image', src: '' },
    });
    expect(bgImg.ok).toBe(false);
    if (!bgImg.ok) {
      expect(bgImg.errors.some((e) => e.code === 'INVALID_BACKGROUND_IMAGE')).toBe(true);
    }

    const bgUnknown = validateTemplateSchema({
      ...base,
      background: { type: 'video' },
    });
    expect(bgUnknown.ok).toBe(false);
    if (!bgUnknown.ok) {
      expect(bgUnknown.errors.some((e) => e.code === 'INVALID_BACKGROUND_TYPE')).toBe(true);
    }
  });

  it('validates all three bodyLayout mode configs and aspect layout subfields', () => {
    const horizBad = validateTemplateSchema({
      ...clone(SAMPLE_EDITORIAL_HORIZONTAL),
      bodyLayout: {
        mode: 'horizontal',
        align: 'right',
        paragraphGap: -5,
        clreq: { kinsoku: 'yes', cjkLatinGapEm: -1, punctuationSqueeze: 1 },
      },
      pagination: 'bad',
    });
    expect(horizBad.ok).toBe(false);
    if (!horizBad.ok) {
      const codes = horizBad.errors.map((e) => e.code);
      expect(codes).toContain('INVALID_HORIZONTAL_ALIGN');
      expect(codes).toContain('INVALID_PARAGRAPH_GAP');
      expect(codes).toContain('INVALID_CLREQ_CONFIG');
      expect(codes).toContain('INVALID_PAGINATION');
    }

    const gridBad = validateTemplateSchema({
      ...clone(SAMPLE_MANUSCRIPT_GRID),
      bodyLayout: {
        mode: 'grid',
        rows: 0,
        cols: 0,
        cellWidth: 0,
        cellHeight: -10,
        rowGap: -1,
        firstLineIndentCells: -2,
        gridBorder: { color: '', width: 0 },
        punctuationHanging: true,
        englishCrossCell: true,
        hideInnerLinesForEnglish: true,
      },
    });
    expect(gridBad.ok).toBe(false);
    if (!gridBad.ok) {
      const codes = gridBad.errors.map((e) => e.code);
      expect(codes).toContain('INVALID_GRID_ROWS');
      expect(codes).toContain('INVALID_GRID_COLS');
      expect(codes).toContain('INVALID_GRID_CELL_SIZE');
      expect(codes).toContain('INVALID_GRID_ROW_GAP');
      expect(codes).toContain('INVALID_GRID_INDENT');
      expect(codes).toContain('INVALID_GRID_BORDER');
    }

    const vertBad = validateTemplateSchema({
      ...clone(SAMPLE_VERTICAL_POETRY),
      bodyLayout: {
        mode: 'vertical',
        writingMode: 'vertical-lr',
        columnGap: -2,
        englishOrientation: 'diagonal',
        punctuationStyle: 'japanese',
      },
    });
    expect(vertBad.ok).toBe(false);
    if (!vertBad.ok) {
      const codes = vertBad.errors.map((e) => e.code);
      expect(codes).toContain('INVALID_WRITING_MODE');
      expect(codes).toContain('INVALID_COLUMN_GAP');
      expect(codes).toContain('INVALID_VERTICAL_ENGLISH_ORIENTATION');
      expect(codes).toContain('INVALID_VERTICAL_PUNCT_STYLE');
    }

    const unknownMode = validateTemplateSchema({
      ...clone(SAMPLE_EDITORIAL_HORIZONTAL),
      bodyLayout: { mode: 'radial' },
    });
    expect(unknownMode.ok).toBe(false);
    if (!unknownMode.ok) {
      expect(unknownMode.errors.some((e) => e.code === 'INVALID_BODY_LAYOUT_MODE')).toBe(true);
    }
  });

  it('validates aspect layout bounds, title geometry, foreground image fields and right-wrap alignment', () => {
    const tpl = clone(SAMPLE_EDITORIAL_HORIZONTAL);
    const layout34 = tpl.layouts['3:4'];
    if (!layout34) throw new Error('expected 3:4 layout');

    const res = validateTemplateSchema({
      ...tpl,
      titleStyle: {
        ...tpl.titleStyle,
        align: 'justify',
      },
      layouts: {
        ...tpl.layouts,
        '3:4': {
          padding: { top: -1, right: 0, bottom: 0, left: 0 },
          bodyBounds: { x: 40, y: 140, width: 460, height: 520 },
          footerHeight: 9999,
          paperPatternRegion: { x: 0, y: 0, width: 100, height: 100 }, // orphan without top-level paperPattern
          gridDimensions: { rows: 10, cols: 10 }, // invalid in horizontal mode
          title: {
            bounds: 'bad-rect',
            fontSize: -10,
            lineHeight: 0,
            curve: 'bad-curve',
          },
          foregroundImages: [
            'not-an-object',
            {
              id: '',
              source: { type: 'single', src: '' },
              pageScope: 'invalid-scope',
              renderRect: { x: -5, y: 0, width: 0, height: 10 },
              interaction: 'floating',
            },
            {
              id: 'bad-right-wrap',
              source: { type: 'unknown' },
              pageScope: 'all',
              // bodyBounds right edge = 500; image right edge = 300 -> inset 200 > 46
              renderRect: { x: 160, y: 200, width: 140, height: 120 },
              interaction: 'wrap',
              wrapSide: 'right',
              gridCutout: { row: 0, col: 0, rowSpan: 1, colSpan: 1 },
            },
          ],
        },
      },
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      const codes = res.errors.map((e) => e.code);
      expect(codes).toContain('INVALID_PADDING');
      expect(codes).toContain('INVALID_FOOTER_HEIGHT');
      expect(codes).toContain('INVALID_TITLE_ALIGN');
      expect(codes).toContain('ORPHAN_PATTERN_REGION');
      expect(codes).toContain('GRID_DIMENSIONS_IN_NON_GRID_MODE');
      expect(codes).toContain('INVALID_FONT_SIZE');
      expect(codes).toContain('INVALID_LINE_HEIGHT');
      expect(codes).toContain('INVALID_RECT');
      expect(codes).toContain('INVALID_CURVE_CONFIG');
      expect(codes).toContain('INVALID_FOREGROUND_IMAGE');
      expect(codes).toContain('INVALID_IMAGE_ID');
      expect(codes).toContain('INVALID_IMAGE_SRC');
      expect(codes).toContain('INVALID_PAGE_SCOPE');
      expect(codes).toContain('INVALID_RECT_DIMENSIONS');
      expect(codes).toContain('INVALID_INTERACTION');
      expect(codes).toContain('INVALID_IMAGE_SOURCE_TYPE');
      expect(codes).toContain('WRAP_NOT_SINGLE_SIDE');
      expect(codes).toContain('GRID_CUTOUT_IN_NON_GRID_MODE');
    }

    // Reject layouts[ratio].title when top-level titleStyle is missing
    const { titleStyle: _omitted, ...noTitleStyle } = clone(SAMPLE_EDITORIAL_HORIZONTAL);
    const missingTopTitle = validateTemplateSchema(noTitleStyle);
    expect(missingTopTitle.ok).toBe(false);
    if (!missingTopTitle.ok) {
      expect(missingTopTitle.errors.some((e) => e.code === 'MISSING_TOP_LEVEL_TITLE_STYLE')).toBe(
        true,
      );
    }
  });

  it('validates image fit, objectPosition, borderRadius, and margin fields', () => {
    const tpl = clone(SAMPLE_EDITORIAL_HORIZONTAL);
    const layout34 = tpl.layouts['3:4'];
    if (!layout34) throw new Error('expected 3:4 layout');

    const bad = validateTemplateSchema({
      ...tpl,
      background: {
        type: 'image',
        src: '/bg.png',
        fit: 'stretch',
        objectPosition: 'diagonal',
      },
      layouts: {
        ...tpl.layouts,
        '3:4': {
          ...layout34,
          foregroundImages: [
            {
              id: 'bad-img-props',
              source: { type: 'single', src: '/img.png' },
              pageScope: 'first',
              renderRect: { x: 40, y: 150, width: 120, height: 120 },
              fit: 'tile',
              objectPosition: 'middle-left',
              borderRadius: -4,
              margin: { top: 8, right: -2, bottom: 8, left: 8 },
              interaction: 'wrap',
              wrapSide: 'left',
            },
          ],
        },
      },
    });

    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      const codes = bad.errors.map((e) => e.code);
      expect(codes).toContain('INVALID_IMAGE_FIT');
      expect(codes).toContain('INVALID_IMAGE_POSITION');
      expect(codes).toContain('INVALID_BORDER_RADIUS');
      expect(codes).toContain('INVALID_IMAGE_MARGIN');
    }
  });

  it('validates top-level paperPattern, per-ratio paperPatternRegion, gridDimensions and forbids pattern in grid mode', () => {
    const tpl = clone(SAMPLE_EDITORIAL_HORIZONTAL);
    const layout34 = tpl.layouts['3:4'];
    if (!layout34) throw new Error('expected 3:4 layout');

    // Valid top-level square-grid (canvas) & dot-grid + per-ratio custom paperPatternRegion Rect
    const validSquare = validateTemplateSchema({
      ...tpl,
      paperPattern: {
        region: 'canvas',
        avoidForegroundImages: true,
        pattern: {
          type: 'square-grid',
          cellSize: 20,
          color: '#E0DCD3',
          lineWidth: 0.75,
          lineStyle: 'solid',
        },
      },
    });
    expect(validSquare.ok).toBe(true);

    const validDotWithCustomRegion = validateTemplateSchema({
      ...tpl,
      paperPattern: {
        region: 'body',
        avoidForegroundImages: true,
        pattern: {
          type: 'dot-grid',
          cellSize: 18,
          dotRadius: 1.5,
          color: '#C7C1B5',
        },
      },
      layouts: {
        ...tpl.layouts,
        '3:4': {
          ...layout34,
          paperPatternRegion: { x: 40, y: 140, width: 460, height: 500 },
        },
      },
    });
    expect(validDotWithCustomRegion.ok).toBe(true);

    // resolveGridDimensions auto-fits from bodyBounds and respects per-ratio gridDimensions
    if (SAMPLE_MANUSCRIPT_GRID.bodyLayout.mode === 'grid') {
      expect(
        resolveGridDimensions(SAMPLE_MANUSCRIPT_GRID.bodyLayout, {
          x: 45,
          y: 144,
          width: 450,
          height: 730,
        }),
      ).toEqual({ rows: 18, cols: 15 });
      expect(
        resolveGridDimensions(
          SAMPLE_MANUSCRIPT_GRID.bodyLayout,
          { x: 45, y: 144, width: 450, height: 730 },
          { rows: 16, cols: 14 },
        ),
      ).toEqual({ rows: 16, cols: 14 });
    }

    // Forbidden in grid mode (top-level check)
    const gridWithPattern = validateTemplateSchema({
      ...clone(SAMPLE_MANUSCRIPT_GRID),
      paperPattern: {
        region: 'body',
        pattern: {
          type: 'ruled-horizontal',
          spacing: 30,
          color: '#ccc',
          lineWidth: 1,
        },
      },
    });
    expect(gridWithPattern.ok).toBe(false);
    if (!gridWithPattern.ok) {
      expect(gridWithPattern.errors.some((e) => e.code === 'PAPER_PATTERN_IN_GRID_MODE')).toBe(
        true,
      );
    }

    // Invalid per-ratio gridDimensions in grid mode
    const badGridDims = validateTemplateSchema({
      ...clone(SAMPLE_MANUSCRIPT_GRID),
      layouts: {
        ...clone(SAMPLE_MANUSCRIPT_GRID.layouts),
        '3:4': {
          ...clone(SAMPLE_MANUSCRIPT_GRID.layouts['3:4']),
          gridDimensions: { rows: 0, cols: -1 },
        },
      },
    });
    expect(badGridDims.ok).toBe(false);
    if (!badGridDims.ok) {
      expect(badGridDims.errors.some((e) => e.code === 'INVALID_GRID_DIMENSIONS')).toBe(true);
    }

    // Invalid pattern configs across all 4 kinds + unknown type + bad top-level region + out-of-bounds per-ratio Rect
    const invalidPatterns: ReadonlyArray<{
      readonly pattern: unknown;
      readonly expected: string[];
    }> = [
      {
        pattern: {
          type: 'ruled-horizontal',
          spacing: 0,
          offsetY: Number.NaN,
          color: '',
          lineWidth: 0,
          lineStyle: 'wavy',
        },
        expected: [
          'INVALID_PATTERN_SPACING',
          'INVALID_PATTERN_OFFSET',
          'INVALID_PATTERN_COLOR',
          'INVALID_PATTERN_LINE_WIDTH',
          'INVALID_PATTERN_LINE_STYLE',
        ],
      },
      {
        pattern: {
          type: 'ruled-vertical',
          spacing: -5,
          offsetX: Number.POSITIVE_INFINITY,
          color: '',
          lineWidth: -1,
          lineStyle: 'dotted',
        },
        expected: [
          'INVALID_PATTERN_SPACING',
          'INVALID_PATTERN_OFFSET',
          'INVALID_PATTERN_COLOR',
          'INVALID_PATTERN_LINE_WIDTH',
          'INVALID_PATTERN_LINE_STYLE',
        ],
      },
      {
        pattern: {
          type: 'square-grid',
          cellSize: 0,
          color: '',
          lineWidth: 0,
        },
        expected: [
          'INVALID_PATTERN_CELL_SIZE',
          'INVALID_PATTERN_COLOR',
          'INVALID_PATTERN_LINE_WIDTH',
        ],
      },
      {
        pattern: {
          type: 'dot-grid',
          cellSize: 10,
          dotRadius: 6, // >= cellSize / 2
          color: '',
        },
        expected: ['INVALID_PATTERN_DOT_RADIUS', 'INVALID_PATTERN_COLOR'],
      },
      {
        pattern: { type: 'hexagon' },
        expected: ['INVALID_PATTERN_TYPE'],
      },
    ];

    for (const tc of invalidPatterns) {
      const r = validateTemplateSchema({
        ...tpl,
        paperPattern: {
          region: 'custom-invalid',
          avoidForegroundImages: 'yes',
          pattern: tc.pattern,
        },
        layouts: {
          ...tpl.layouts,
          '3:4': {
            ...layout34,
            paperPatternRegion: { x: 0, y: 0, width: 999, height: 100 },
          },
        },
      });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        const codes = r.errors.map((e) => e.code);
        expect(codes).toContain('INVALID_PATTERN_REGION');
        expect(codes).toContain('INVALID_PATTERN_AVOID_IMAGES');
        expect(codes).toContain('RECT_OUT_OF_BOUNDS');
        for (const exp of tc.expected) {
          expect(codes).toContain(exp);
        }
      }
    }
  });
});
