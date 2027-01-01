// SPDX-License-Identifier: Apache-2.0

import type { TemplateSchema } from '../schema/template.js';

/**
 * Sample 1: Editorial horizontal template with left-anchored single-side image wrap.
 */
export const SAMPLE_EDITORIAL_HORIZONTAL: TemplateSchema = {
  schemaVersion: 1,
  id: 'sample-editorial-wrap',
  name: '晨光杂志 · 单侧绕图',
  description: '现代极简横排图文模板，首图支持贴左单侧绕排与 CLREQ 中文排版微调。',
  author: 'xiaozhitou',
  tags: ['horizontal', 'editorial', 'wrap'],
  supportedAspectRatios: ['3:4', '4:5', '1:1'],
  defaultAspectRatio: '3:4',
  fonts: {
    cjk: ['noto-serif-sc'],
    latin: ['lora'],
  },
  background: {
    type: 'solid',
    color: '#FAF7F2',
  },
  bodyStyle: {
    fontSize: 20,
    lineHeight: 34,
    fontWeight: 400,
    fontStyle: 'normal',
    fill: '#23201D',
    cjkFontId: 'noto-serif-sc',
    latinFontId: 'lora',
    letterSpacing: 0.4,
  },
  bodyLayout: {
    mode: 'horizontal',
    align: 'justify',
    paragraphGap: 16,
    firstLineIndentEm: 0,
    clreq: {
      kinsoku: true,
      cjkLatinGapEm: 0.22,
      punctuationSqueeze: true,
    },
  },
  pagination: {
    strategy: 'paragraph',
    minOrphanLines: 2,
    minWidowLines: 2,
  },
  pageNumber: {
    enabled: true,
    format: 'current-total',
    align: 'right',
    offsetY: 22,
    style: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: 400,
      fontStyle: 'normal',
      fill: '#8C857B',
      cjkFontId: 'noto-serif-sc',
      latinFontId: 'lora',
    },
  },
  layouts: {
    '3:4': {
      padding: { top: 44, right: 40, bottom: 44, left: 40 },
      title: {
        align: 'left',
        bounds: { x: 40, y: 44, width: 460, height: 76 },
        style: {
          fontSize: 32,
          lineHeight: 42,
          fontWeight: 700,
          fontStyle: 'normal',
          fill: '#1A1816',
          cjkFontId: 'noto-serif-sc',
          latinFontId: 'lora',
        },
      },
      bodyBounds: { x: 40, y: 140, width: 460, height: 520 },
      foregroundImages: [
        {
          id: 'editorial-sticker-left',
          source: { type: 'single', src: '/assets/samples/editorial-botanical.svg' },
          pageScope: 'first',
          renderRect: { x: 40, y: 152, width: 144, height: 180 },
          fit: 'cover',
          objectPosition: 'center',
          borderRadius: 8,
          interaction: 'wrap',
          wrapSide: 'left',
          margin: 14,
          obstacle: {
            type: 'rect',
            rect: { x: 40, y: 152, width: 144, height: 180 },
          },
        },
      ],
      footerHeight: 40,
    },
    '4:5': {
      padding: { top: 40, right: 40, bottom: 40, left: 40 },
      title: {
        align: 'left',
        bounds: { x: 40, y: 40, width: 460, height: 72 },
        style: {
          fontSize: 30,
          lineHeight: 40,
          fontWeight: 700,
          fontStyle: 'normal',
          fill: '#1A1816',
          cjkFontId: 'noto-serif-sc',
          latinFontId: 'lora',
        },
      },
      bodyBounds: { x: 40, y: 132, width: 460, height: 486 },
      foregroundImages: [
        {
          id: 'editorial-sticker-left',
          source: { type: 'single', src: '/assets/samples/editorial-botanical.svg' },
          pageScope: 'first',
          renderRect: { x: 40, y: 144, width: 136, height: 170 },
          fit: 'cover',
          objectPosition: 'center',
          borderRadius: 8,
          interaction: 'wrap',
          wrapSide: 'left',
          margin: 14,
        },
      ],
      footerHeight: 38,
    },
    '1:1': {
      padding: { top: 36, right: 38, bottom: 36, left: 38 },
      title: {
        align: 'left',
        bounds: { x: 38, y: 36, width: 464, height: 64 },
        style: {
          fontSize: 28,
          lineHeight: 36,
          fontWeight: 700,
          fontStyle: 'normal',
          fill: '#1A1816',
          cjkFontId: 'noto-serif-sc',
          latinFontId: 'lora',
        },
      },
      bodyBounds: { x: 38, y: 116, width: 464, height: 372 },
      foregroundImages: [],
      footerHeight: 34,
    },
  },
};

/**
 * Sample 2: Classic Chinese manuscript grid template with English cross-cell layout & hanging punctuation.
 */
export const SAMPLE_MANUSCRIPT_GRID: TemplateSchema = {
  schemaVersion: 1,
  id: 'sample-manuscript-grid',
  name: '绿格原稿纸 · 手写感',
  description: '经典 15 列中文原稿用纸，支持标点行尾挂出与英文单词跨格连续排布。',
  author: 'xiaozhitou',
  tags: ['grid', 'manuscript', 'retro'],
  supportedAspectRatios: ['3:4', '9:16'],
  defaultAspectRatio: '3:4',
  fonts: {
    cjk: ['lxgw-wenkai'],
    latin: ['inter'],
  },
  background: {
    type: 'solid',
    color: '#F6F3E8',
  },
  bodyStyle: {
    fontSize: 22,
    lineHeight: 30,
    fontWeight: 400,
    fontStyle: 'normal',
    fill: '#2B2B2B',
    cjkFontId: 'lxgw-wenkai',
    latinFontId: 'inter',
  },
  bodyLayout: {
    mode: 'grid',
    rows: 13,
    cols: 15,
    cellWidth: 30,
    cellHeight: 30,
    rowGap: 10,
    gridBorder: {
      color: '#6C9A7F',
      width: 1,
    },
    punctuationHanging: true,
    englishCrossCell: true,
    hideInnerLinesForEnglish: true,
  },
  pagination: {
    strategy: 'greedy',
    minOrphanLines: 2,
    minWidowLines: 2,
  },
  pageNumber: {
    enabled: true,
    format: 'current',
    align: 'center',
    offsetY: 18,
    style: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: 400,
      fontStyle: 'normal',
      fill: '#6C9A7F',
      cjkFontId: 'lxgw-wenkai',
      latinFontId: 'inter',
    },
  },
  layouts: {
    '3:4': {
      padding: { top: 44, right: 45, bottom: 44, left: 45 },
      title: {
        align: 'center',
        bounds: { x: 45, y: 40, width: 450, height: 56 },
        style: {
          fontSize: 28,
          lineHeight: 36,
          fontWeight: 600,
          fontStyle: 'normal',
          fill: '#1F3A2B',
          cjkFontId: 'lxgw-wenkai',
          latinFontId: 'inter',
        },
      },
      bodyBounds: { x: 45, y: 118, width: 450, height: 510 },
      foregroundImages: [
        {
          id: 'stamp-bottom-right',
          source: { type: 'single', src: '/assets/samples/grid-stamp.svg' },
          pageScope: 'last',
          renderRect: { x: 405, y: 538, width: 90, height: 90 },
          fit: 'contain',
          interaction: 'skip',
          gridCutout: { row: 10, col: 12, rowSpan: 3, colSpan: 3 },
        },
      ],
      footerHeight: 40,
    },
    '9:16': {
      padding: { top: 56, right: 45, bottom: 56, left: 45 },
      title: {
        align: 'center',
        bounds: { x: 45, y: 52, width: 450, height: 64 },
        style: {
          fontSize: 28,
          lineHeight: 36,
          fontWeight: 600,
          fontStyle: 'normal',
          fill: '#1F3A2B',
          cjkFontId: 'lxgw-wenkai',
          latinFontId: 'inter',
        },
      },
      bodyBounds: { x: 45, y: 144, width: 450, height: 730 },
      foregroundImages: [],
      footerHeight: 44,
    },
  },
};

/**
 * Sample 3: Traditional Chinese vertical poetry template with curved title & subtle vertical ruled lines.
 */
export const SAMPLE_VERTICAL_POETRY: TemplateSchema = {
  schemaVersion: 1,
  id: 'sample-vertical-poetry',
  name: '月白诗笺 · 竖排曲线题',
  description: '传统右向左竖排诗笺，首图配拱形单行曲线标题、淡墨竖线乌丝栏与纵中横英文支持。',
  author: 'xiaozhitou',
  tags: ['vertical', 'poetry', 'curved-title', 'ruled-vertical'],
  supportedAspectRatios: ['3:4', '9:16'],
  defaultAspectRatio: '3:4',
  fonts: {
    cjk: ['noto-serif-tc'],
    latin: ['lora'],
  },
  background: {
    type: 'gradient',
    angleDeg: 180,
    stops: [
      { offset: 0, color: '#F2F5F7' },
      { offset: 1, color: '#E6ECEF' },
    ],
  },
  bodyStyle: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: 400,
    fontStyle: 'normal',
    fill: '#1E2A32',
    cjkFontId: 'noto-serif-tc',
    latinFontId: 'lora',
    letterSpacing: 3,
  },
  bodyLayout: {
    mode: 'vertical',
    writingMode: 'vertical-rl',
    columnGap: 20,
    englishOrientation: 'tate-chu-yoko',
    punctuationStyle: 'traditional-center',
    poetryAlign: 'top',
  },
  pagination: {
    strategy: 'stanza',
    minOrphanLines: 2,
    minWidowLines: 2,
  },
  pageNumber: {
    enabled: true,
    format: 'chinese',
    align: 'center',
    offsetY: 20,
    style: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: 400,
      fontStyle: 'normal',
      fill: '#60727F',
      cjkFontId: 'noto-serif-tc',
      latinFontId: 'lora',
    },
  },
  layouts: {
    '3:4': {
      padding: { top: 44, right: 48, bottom: 44, left: 48 },
      title: {
        align: 'center',
        bounds: { x: 48, y: 36, width: 444, height: 96 },
        style: {
          fontSize: 30,
          lineHeight: 36,
          fontWeight: 600,
          fontStyle: 'normal',
          fill: '#162129',
          cjkFontId: 'noto-serif-tc',
          latinFontId: 'lora',
        },
        curve: {
          path: 'M 68,112 Q 270,48 472,112',
          minFontSize: 18,
          fallbackToStraight: true,
        },
      },
      bodyBounds: { x: 48, y: 152, width: 444, height: 500 },
      paperPattern: {
        region: 'body',
        avoidForegroundImages: false,
        pattern: {
          type: 'ruled-vertical',
          spacing: 52,
          offsetX: 0,
          color: '#CBD6DD',
          lineWidth: 0.75,
          lineStyle: 'solid',
        },
      },
      foregroundImages: [
        {
          id: 'ink-mountain-overlay',
          source: { type: 'single', src: '/assets/samples/ink-mist.svg' },
          pageScope: 'all',
          renderRect: { x: 0, y: 540, width: 540, height: 180 },
          fit: 'cover',
          objectPosition: 'bottom',
          interaction: 'overlay',
          opacity: 0.25,
          zIndex: 1,
        },
      ],
      footerHeight: 42,
    },
    '9:16': {
      padding: { top: 64, right: 48, bottom: 64, left: 48 },
      title: {
        align: 'center',
        bounds: { x: 48, y: 54, width: 444, height: 100 },
        style: {
          fontSize: 32,
          lineHeight: 38,
          fontWeight: 600,
          fontStyle: 'normal',
          fill: '#162129',
          cjkFontId: 'noto-serif-tc',
          latinFontId: 'lora',
        },
        curve: {
          path: 'M 68,132 Q 270,64 472,132',
          minFontSize: 18,
          fallbackToStraight: true,
        },
      },
      bodyBounds: { x: 48, y: 184, width: 444, height: 690 },
      paperPattern: {
        region: 'body',
        avoidForegroundImages: false,
        pattern: {
          type: 'ruled-vertical',
          spacing: 52,
          offsetX: 0,
          color: '#CBD6DD',
          lineWidth: 0.75,
          lineStyle: 'solid',
        },
      },
      foregroundImages: [],
      footerHeight: 48,
    },
  },
};

/**
 * Sample 4: Modern lined notebook template — horizontal handwritten style with ruled lines
 * strictly inside bodyBounds and automatically clipped around right-anchored foreground photos.
 */
export const SAMPLE_NOTEBOOK_RULED: TemplateSchema = {
  schemaVersion: 1,
  id: 'sample-notebook-ruled',
  name: '奶油横线本 · 手写随笔',
  description: '现代横线笔记本模板，横线仅存于正文区并自动让开标题与前景照片，适配手写体排版。',
  author: 'xiaozhitou',
  tags: ['horizontal', 'notebook', 'ruled-horizontal'],
  supportedAspectRatios: ['3:4', '4:5', '1:1'],
  defaultAspectRatio: '3:4',
  fonts: {
    cjk: ['lxgw-wenkai'],
    latin: ['lora'],
  },
  background: {
    type: 'solid',
    color: '#FCF9F2',
  },
  bodyStyle: {
    fontSize: 20,
    lineHeight: 34,
    fontWeight: 400,
    fontStyle: 'normal',
    fill: '#2E2A25',
    cjkFontId: 'lxgw-wenkai',
    latinFontId: 'lora',
  },
  bodyLayout: {
    mode: 'horizontal',
    align: 'left',
    paragraphGap: 0,
    clreq: {
      kinsoku: true,
      cjkLatinGapEm: 0.2,
      punctuationSqueeze: false,
    },
  },
  pagination: {
    strategy: 'greedy',
    minOrphanLines: 2,
    minWidowLines: 2,
  },
  pageNumber: {
    enabled: true,
    format: 'current-total',
    align: 'center',
    offsetY: 20,
    style: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: 400,
      fontStyle: 'normal',
      fill: '#9C9284',
      cjkFontId: 'lxgw-wenkai',
      latinFontId: 'lora',
    },
  },
  layouts: {
    '3:4': {
      padding: { top: 44, right: 42, bottom: 44, left: 42 },
      title: {
        align: 'left',
        bounds: { x: 42, y: 42, width: 456, height: 64 },
        style: {
          fontSize: 28,
          lineHeight: 36,
          fontWeight: 600,
          fontStyle: 'normal',
          fill: '#26211C',
          cjkFontId: 'lxgw-wenkai',
          latinFontId: 'lora',
        },
      },
      bodyBounds: { x: 42, y: 126, width: 456, height: 530 },
      paperPattern: {
        region: 'body',
        avoidForegroundImages: true,
        pattern: {
          type: 'ruled-horizontal',
          spacing: 34,
          offsetY: 30,
          color: '#DFD7C8',
          lineWidth: 1,
          lineStyle: 'solid',
        },
      },
      foregroundImages: [
        {
          id: 'notebook-polaroid-right',
          source: { type: 'single', src: '/assets/samples/notebook-coffee.svg' },
          pageScope: 'first',
          renderRect: { x: 358, y: 136, width: 140, height: 168 },
          fit: 'cover',
          objectPosition: 'center',
          borderRadius: 10,
          interaction: 'wrap',
          wrapSide: 'right',
          margin: { top: 6, right: 0, bottom: 10, left: 16 },
        },
      ],
      footerHeight: 40,
    },
    '4:5': {
      padding: { top: 40, right: 42, bottom: 40, left: 42 },
      title: {
        align: 'left',
        bounds: { x: 42, y: 38, width: 456, height: 60 },
        style: {
          fontSize: 27,
          lineHeight: 34,
          fontWeight: 600,
          fontStyle: 'normal',
          fill: '#26211C',
          cjkFontId: 'lxgw-wenkai',
          latinFontId: 'lora',
        },
      },
      bodyBounds: { x: 42, y: 118, width: 456, height: 498 },
      paperPattern: {
        region: 'body',
        avoidForegroundImages: true,
        pattern: {
          type: 'ruled-horizontal',
          spacing: 34,
          offsetY: 30,
          color: '#DFD7C8',
          lineWidth: 1,
          lineStyle: 'solid',
        },
      },
      foregroundImages: [],
      footerHeight: 38,
    },
    '1:1': {
      padding: { top: 36, right: 40, bottom: 36, left: 40 },
      title: {
        align: 'left',
        bounds: { x: 40, y: 34, width: 460, height: 54 },
        style: {
          fontSize: 26,
          lineHeight: 32,
          fontWeight: 600,
          fontStyle: 'normal',
          fill: '#26211C',
          cjkFontId: 'lxgw-wenkai',
          latinFontId: 'lora',
        },
      },
      bodyBounds: { x: 40, y: 106, width: 460, height: 378 },
      paperPattern: {
        region: 'body',
        avoidForegroundImages: true,
        pattern: {
          type: 'ruled-horizontal',
          spacing: 34,
          offsetY: 30,
          color: '#DFD7C8',
          lineWidth: 1,
          lineStyle: 'dashed',
        },
      },
      foregroundImages: [],
      footerHeight: 34,
    },
  },
};

export const SAMPLE_TEMPLATES: readonly TemplateSchema[] = [
  SAMPLE_EDITORIAL_HORIZONTAL,
  SAMPLE_NOTEBOOK_RULED,
  SAMPLE_MANUSCRIPT_GRID,
  SAMPLE_VERTICAL_POETRY,
];
