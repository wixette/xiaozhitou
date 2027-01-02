// SPDX-License-Identifier: Apache-2.0

import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/lora/400.css';
import '@fontsource/lora/700.css';
import '@fontsource/lxgw-wenkai/400.css';
import '@fontsource/noto-serif-sc/400.css';
import '@fontsource/noto-serif-sc/700.css';

import {
  type AspectRatioId,
  CANVAS_ASPECT_RATIOS,
  CANVAS_PRESETS,
  canUsePretextInRuntime,
  collectDocumentImageUrls,
  collectTemplateFontRequests,
  type DocumentRenderIR,
  type ExportedPageBlob,
  type ExportQuality,
  ensureFontsLoaded,
  estimateRgbaBytes,
  exportDocumentToBlobs,
  type ForegroundImageSpec,
  getExportDimensions,
  layoutDocument,
  loadImageMap,
  type PageNumberFormat,
  type PageNumberNumeral,
  type PaginationStrategy,
  renderPageToCanvas,
  SAMPLE_EDITORIAL_HORIZONTAL,
  SAMPLE_MANUSCRIPT_GRID,
  SAMPLE_NOTEBOOK_RULED,
  SAMPLE_TEMPLATES,
  SAMPLE_VERTICAL_POETRY,
  type TemplateSchema,
  type VerticalEnglishOrientation,
  type VerticalPunctuationStyle,
  validateTemplateSchema,
} from '@xiaozhitou/core';
import './style.css';

const STUDIO_TEMPLATES: readonly TemplateSchema[] = [
  SAMPLE_EDITORIAL_HORIZONTAL,
  SAMPLE_NOTEBOOK_RULED,
  SAMPLE_MANUSCRIPT_GRID,
  SAMPLE_VERTICAL_POETRY,
];

type ImageModeOverride = 'default' | 'wrap' | 'wrap-circle' | 'skip' | 'overlay' | 'none';
type GridEnglishOverride = 'cross-hide' | 'cross-show' | 'char-by-char';
type GridStampMode = 'cutout' | 'overlay' | 'none';
type VerticalImageMode = 'overlay' | 'skip-col' | 'none';
type PageNumberOverride =
  | 'default'
  | 'current-total:arabic'
  | 'current-total:chinese'
  | 'current-total:roman'
  | 'current:arabic'
  | 'current:chinese'
  | 'current:chinese:di-ye'
  | 'current:roman'
  | 'off';

const DEFAULT_TITLE = '小纸头 · 图文绕排与中文微调';
const DEFAULT_BODY = `欢迎体验小纸头（xiaozhitou）v0.0.3！这一版本正式上线了前景图单侧绕排（支持矩形、圆形与凸多边形障碍物）、跳过所在行、文字覆盖图片，以及面向出版级观感的 CLREQ 中文排版微调。

当你读到《宋词三百首》，“月白风清”（尤其是连续全角标点如《小纸头》，“轻排版”！），引擎会自动收紧连续标点间的冗余留白，同时严守行首/行尾避头尾禁则，不让逗号、句号或右书名号孤零零地落在新行开头。

在底层架构上，我们用 @chenglou/pretext/rich-inline 结合单侧障碍物区间减法，每一行都会动态计算可用宽度，让文字顺着插画边缘自然流淌；在「奶油横线本」里，即使跳过前景图所在行，后续每一行文字依然严格锁死在 34px 横线节拍上，零累计漂移。

你可以尝试切换左侧的「前景图交互模式（绕排 / 圆形绕排 / 跳过行 / 覆盖 / 隐藏）」，或点击「密集标点测试文案」快速检验中英文混排、避头尾与标点挤压效果！`;

const DENSE_PUNCT_TITLE = '《排版札记》：“标点与留白”';
const DENSE_PUNCT_BODY = `读《小纸头》，“横排图文”与“中文微调”（包括《CLREQ》中文排版需求），往往成败都在细微处：比如「书名号」接「引号」——《诗经》、“风雅颂”——或是连续标点（《测试》），若不做挤压，行内就会裂开大片空白……

再看中西文混排：当 Pretext 遇到 Canvas 2D、TypeScript 5.8、HTTP/3、v0.0.3 等西文与数字时，前后自动插入 0.22em 盘古之白，而全角括号里的（English Text）不再额外加宽，两端对齐（justify）也不把英文单词硬生生撕开。

最后再检验一段长文跨页：无论切换为「贴边单侧绕排（矩形/圆形）」、「跳过所在行」还是「文字覆盖图片」，所有卡片都能在 2×（普通）与 3×（高精）下保持 100% 像素一致！`;

const GRID_DEMO_TITLE = '绿格原稿纸 · 中西混排';
const GRID_DEMO_BODY = `一二三四五六七八九十甲乙丙》，中文原稿纸遇到行首禁则标点时自动挂出至上行右侧留白处，绝不破坏方格齐整。

在方格里写英文专有名词如 TypeScript、Canvas、Pretext 或 xiaozhitou（v0.0.4）时，单词按实测宽度连续跨格排布并自动隐藏内部竖线——既不断词，也不被竖格线劈成碎片……

如果遇到极长英文词如 Supercalifragilisticexpialidocious，引擎会按行宽优雅切分，绝不冲出方格边框；翻到尾页时，右下角 3×3 整数网格块自动留空，红泥印章「小纸头印」稳稳落款，页脚则以自然中文显示「第一页，共二页」。`;

const VERTICAL_DEMO_TITLE = '月白詩箋 · 豎排雅集';
const VERTICAL_DEMO_BODY = `《靜夜思》——李白
床前明月光，
疑是地上霜。
舉頭望明月，
低頭思故鄉。

《春曉》——孟浩然
春眠不覺曉，
處處聞啼鳥。
夜來風雨聲，
花落知多少。

乙巳 2026 「小紙頭」
AI 與 TypeScript 詩箋！
No.1 豎排英文測試……`;

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function mustQuery<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Required element not found: ${selector}`);
  return el;
}

/**
 * Applies interactive v0.0.3 foreground image override (wrap / circle wrap / skip / overlay / none)
 * onto a cloned template so developers and reviewers can inspect all 3 interactions in one click.
 */
interface GridStudioOverrides {
  readonly indentCells: number;
  readonly englishMode: GridEnglishOverride;
  readonly hanging: boolean;
  readonly stampMode: GridStampMode;
}

interface VerticalStudioOverrides {
  readonly englishOrientation: VerticalEnglishOrientation;
  readonly punctuationStyle: VerticalPunctuationStyle;
  readonly poetryAlign: 'top' | 'center';
  readonly imageMode: VerticalImageMode;
}

function buildEffectiveTemplate(
  base: TemplateSchema,
  ratio: AspectRatioId,
  imageMode: ImageModeOverride,
  pageNumberMode: PageNumberOverride,
  gridOverrides: GridStudioOverrides,
  verticalOverrides: VerticalStudioOverrides,
): TemplateSchema {
  let tpl: TemplateSchema = structuredClone(base);

  if (pageNumberMode !== 'default' && tpl.pageNumber) {
    if (pageNumberMode === 'off') {
      tpl = { ...tpl, pageNumber: { ...tpl.pageNumber, enabled: false } };
    } else if (pageNumberMode === 'current:chinese:di-ye') {
      tpl = {
        ...tpl,
        pageNumber: {
          ...tpl.pageNumber,
          enabled: true,
          format: 'current',
          numeral: 'chinese',
          pattern: '第{current}页',
        },
      };
    } else {
      const [format, numeral] = pageNumberMode.split(':') as [PageNumberFormat, PageNumberNumeral];
      tpl = {
        ...tpl,
        pageNumber: { ...tpl.pageNumber, enabled: true, format, numeral, pattern: undefined },
      };
    }
  }

  if (tpl.bodyLayout.mode === 'grid') {
    tpl = {
      ...tpl,
      bodyLayout: {
        ...tpl.bodyLayout,
        firstLineIndentCells: gridOverrides.indentCells,
        englishCrossCell: gridOverrides.englishMode !== 'char-by-char',
        hideInnerLinesForEnglish: gridOverrides.englishMode === 'cross-hide',
        punctuationHanging: gridOverrides.hanging,
      },
    };
    const aspect = tpl.layouts[ratio];
    if (aspect) {
      if (gridOverrides.stampMode === 'none') {
        tpl.layouts[ratio] = { ...aspect, foregroundImages: [] };
      } else if (gridOverrides.stampMode === 'overlay' && aspect.foregroundImages[0]) {
        tpl.layouts[ratio] = {
          ...aspect,
          foregroundImages: [
            {
              ...aspect.foregroundImages[0],
              interaction: 'overlay',
              gridCutout: undefined,
              opacity: 0.45,
              zIndex: 120,
            },
          ],
        };
      }
    }
    return tpl;
  }

  if (tpl.bodyLayout.mode === 'vertical') {
    const verticalLayout = tpl.bodyLayout;
    tpl = {
      ...tpl,
      bodyLayout: {
        ...verticalLayout,
        englishOrientation: verticalOverrides.englishOrientation,
        punctuationStyle: verticalOverrides.punctuationStyle,
        poetryAlign: verticalOverrides.poetryAlign,
      },
    };
    const aspect = tpl.layouts[ratio];
    if (aspect) {
      if (verticalOverrides.imageMode === 'none') {
        tpl.layouts[ratio] = { ...aspect, foregroundImages: [] };
      } else if (verticalOverrides.imageMode === 'skip-col') {
        const colStep = tpl.bodyStyle.lineHeight + verticalLayout.columnGap;
        const rightEdge = aspect.bodyBounds.x + aspect.bodyBounds.width;
        const skipWidth = colStep * 2 - 12;
        const skipX = rightEdge - colStep * 5 + 6;
        tpl.layouts[ratio] = {
          ...aspect,
          foregroundImages: [
            {
              id: 'vertical-skip-botanical',
              source: { type: 'single', src: '/assets/samples/editorial-botanical.svg' },
              pageScope: 'first',
              renderRect: {
                x: skipX,
                y: aspect.bodyBounds.y + 40,
                width: skipWidth,
                height: Math.min(280, aspect.bodyBounds.height - 80),
              },
              fit: 'cover',
              borderRadius: 8,
              interaction: 'skip',
              margin: 4,
              opacity: 0.92,
              zIndex: 10,
            },
          ],
        };
      }
    }
    return tpl;
  }

  if (imageMode === 'default') return tpl;
  const aspect = tpl.layouts[ratio];
  if (!aspect) return tpl;

  if (imageMode === 'none') {
    tpl.layouts[ratio] = { ...aspect, foregroundImages: [] };
    return tpl;
  }

  // Ensure even ratios without a default image (like 1:1) get a clean anchored demo image when overridden
  const baseImg: ForegroundImageSpec = aspect.foregroundImages[0] ?? {
    id: 'demo-override-img',
    source: {
      type: 'single',
      src:
        base.id === 'sample-notebook-ruled'
          ? '/assets/samples/notebook-coffee.svg'
          : '/assets/samples/editorial-botanical.svg',
    },
    pageScope: 'first',
    renderRect:
      base.id === 'sample-notebook-ruled'
        ? {
            x: aspect.bodyBounds.x + aspect.bodyBounds.width - 136,
            y: aspect.bodyBounds.y + 8,
            width: 136,
            height: 156,
          }
        : {
            x: aspect.bodyBounds.x,
            y: aspect.bodyBounds.y + 8,
            width: 136,
            height: 156,
          },
    fit: 'cover',
    objectPosition: 'center',
    borderRadius: 10,
    interaction: 'wrap',
    wrapSide: base.id === 'sample-notebook-ruled' ? 'right' : 'left',
    margin: 14,
  };

  let mutated: ForegroundImageSpec;
  if (imageMode === 'wrap') {
    const side = baseImg.wrapSide ?? (base.id === 'sample-notebook-ruled' ? 'right' : 'left');
    mutated = {
      ...baseImg,
      interaction: 'wrap',
      wrapSide: side,
      opacity: 1,
      obstacle: { type: 'rect', rect: baseImg.renderRect },
    };
  } else if (imageMode === 'wrap-circle') {
    const side = baseImg.wrapSide ?? (base.id === 'sample-notebook-ruled' ? 'right' : 'left');
    const diameter = Math.min(
      Math.round(aspect.bodyBounds.width * 0.54),
      Math.round(aspect.bodyBounds.height * 0.58),
      248,
    );
    const maxOffsetY = Math.max(8, aspect.bodyBounds.height - diameter - 34);
    const offsetY = Math.min(Math.round(base.bodyStyle.lineHeight * 1.65), maxOffsetY);
    const circleRect = {
      x:
        side === 'left'
          ? aspect.bodyBounds.x
          : aspect.bodyBounds.x + aspect.bodyBounds.width - diameter,
      y: aspect.bodyBounds.y + offsetY,
      width: diameter,
      height: diameter,
    };
    mutated = {
      ...baseImg,
      source: { type: 'single', src: '/assets/samples/editorial-circle.svg' },
      renderRect: circleRect,
      fit: 'contain',
      borderRadius: diameter / 2,
      interaction: 'wrap',
      wrapSide: side,
      margin: 10,
      opacity: 1,
      obstacle: {
        type: 'circle',
        cx: circleRect.x + diameter / 2,
        cy: circleRect.y + diameter / 2,
        radius: diameter / 2,
      },
    };
  } else if (imageMode === 'skip') {
    const lineHeight = base.bodyStyle.lineHeight;
    const centeredWidth = Math.min(300, aspect.bodyBounds.width);
    const bannerHeight = Math.round(centeredWidth / 2);
    const centeredX = aspect.bodyBounds.x + (aspect.bodyBounds.width - centeredWidth) / 2;
    // Center the banner strictly inside an integer-row window so top/bottom visual gaps match
    // and ruled-notebook lines stay cleanly clipped without spilling into adjacent text rows.
    const slotRows = Math.ceil((bannerHeight + 16) / lineHeight);
    const bandHeight = slotRows * lineHeight;
    const maxStartRow = Math.max(
      0,
      Math.floor((aspect.bodyBounds.height - bandHeight) / lineHeight) - 1,
    );
    const startRow = Math.min(2, maxStartRow);
    const verticalInset = (bandHeight - bannerHeight) / 2;
    const safeMarginY = Math.max(2, Math.floor(verticalInset) - 2);
    mutated = {
      ...baseImg,
      source: { type: 'single', src: '/assets/samples/editorial-banner.svg' },
      renderRect: {
        x: centeredX,
        y: aspect.bodyBounds.y + startRow * lineHeight + verticalInset,
        width: centeredWidth,
        height: bannerHeight,
      },
      fit: 'contain',
      borderRadius: 10,
      interaction: 'skip',
      wrapSide: undefined,
      obstacle: undefined,
      opacity: 1,
      margin: { top: safeMarginY, right: 12, bottom: safeMarginY, left: 12 },
    };
  } else {
    // overlay
    mutated = {
      ...baseImg,
      interaction: 'overlay',
      wrapSide: undefined,
      obstacle: undefined,
      opacity: 0.24,
      zIndex: 0,
    };
  }

  tpl.layouts[ratio] = { ...aspect, foregroundImages: [mutated] };
  return tpl;
}

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) {
  throw new Error('Root #app element not found.');
}

app.innerHTML = `
  <main class="container">
    <header>
      <div>
        <h1>小纸头 <span class="badge">v0.0.5</span></h1>
        <p class="subtitle">繁中豎排古詩（vertical-rl / 縱中橫 / 標點映射）· 中文原稿用纸 · 横排单侧绕图</p>
      </div>
      <nav class="tabs" aria-label="视图切换">
        <button type="button" id="tab-studio" class="active">卡片排版预览与导出</button>
        <button type="button" id="tab-schema">TemplateSchema 校验台</button>
      </nav>
    </header>

    <section id="panel-studio" class="mvp-layout">
      <aside>
        <div class="card">
          <h2>排版设置</h2>
          <div class="field">
            <label>模板（横排图文 · 横线本 · 原稿纸 · 竖排古诗）</label>
            <div class="btn-group" id="mvp-template-buttons"></div>
          </div>

          <div class="field">
            <label>画布比例（当前模板支持子集）</label>
            <div class="btn-group" id="ratio-buttons"></div>
          </div>

          <div class="field" id="image-mode-field">
            <label for="image-mode-select">前景图交互模式（横排验证）</label>
            <select id="image-mode-select">
              <option value="default">遵循模板默认（首图绕排）</option>
              <option value="wrap">贴边单侧绕排 — 矩形 (wrap)</option>
              <option value="wrap-circle">贴边单侧绕排 — 圆形 (circle wrap)</option>
              <option value="skip">跳过所在行 (skip)</option>
              <option value="overlay">文字覆盖图片 (overlay)</option>
              <option value="none">隐藏前景图</option>
            </select>
          </div>

          <div id="grid-options-group" class="hidden">
            <div class="field">
              <label for="grid-english-select">稿纸英文跨格模式（v0.0.4 验证）</label>
              <select id="grid-english-select">
                <option value="cross-hide">跨格连排 + 隐藏内部竖线（推荐）</option>
                <option value="cross-show">跨格连排 + 保留内部竖线</option>
                <option value="char-by-char">逐字母占格（对照组）</option>
              </select>
            </div>
            <div class="field">
              <label for="grid-stamp-select">尾页印章前景图（稿纸仅支持整数扣图 / 盖印覆盖）</label>
              <select id="grid-stamp-select">
                <option value="cutout">3×3 整数网格扣图（skip + gridCutout）</option>
                <option value="overlay">红泥盖印覆盖（overlay，不扣方格）</option>
                <option value="none">隐藏尾页印章</option>
              </select>
            </div>
            <div class="field">
              <label>稿纸排版开关</label>
              <div class="btn-group" id="grid-toggle-buttons">
                <button type="button" id="grid-indent-btn" class="active">首行空两格</button>
                <button type="button" id="grid-hanging-btn" class="active">行尾标点挂出</button>
              </div>
            </div>
          </div>

          <div id="vertical-options-group" class="hidden">
            <div class="field">
              <label for="vertical-english-select">竖排英文朝向（v0.0.5 ADR-006）</label>
              <select id="vertical-english-select">
                <option value="tate-chu-yoko">自动纵中横（1~4位数字/缩写）+ 长词 90° 侧排</option>
                <option value="sideways">标准 90° 侧排（全部英文沿列向下）</option>
                <option value="upright">全正立堆叠（装饰短句选项）</option>
              </select>
            </div>
            <div class="field">
              <label for="vertical-punct-select">竖排标点地区风格</label>
              <select id="vertical-punct-select">
                <option value="traditional-center">繁中居中（台湾/港澳习惯）</option>
                <option value="mainland">大陆右上（，。、 偏右上角）</option>
              </select>
            </div>
            <div class="field">
              <label for="vertical-image-select">竖排前景配图模式</label>
              <select id="vertical-image-select">
                <option value="overlay">底部淡墨远山覆盖（overlay）</option>
                <option value="skip-col">跳过整列插画（skip column）</option>
                <option value="none">隐藏前景图</option>
              </select>
            </div>
            <div class="field">
              <label>诗歌列对齐</label>
              <div class="btn-group">
                <button type="button" id="vertical-align-btn">诗行纵向居中</button>
              </div>
            </div>
          </div>

          <div class="field">
            <label for="pagination-select">分页策略</label>
            <select id="pagination-select">
              <option value="default">遵循模板默认策略</option>
              <option value="greedy">满页分页（逐行填满）</option>
              <option value="paragraph">段落边界分页</option>
              <option value="stanza">诗歌按节分页（空行分节）</option>
            </select>
          </div>

          <div class="field">
            <label for="page-number-select">页码样式（格式 × 数制 × 模板）</label>
            <select id="page-number-select">
              <option value="default">遵循模板默认（杂志 1 / 2 · 横线本 第一页，共二页）</option>
              <option value="current-total:chinese">当前 / 总页 · 中文（第一页，共二页）</option>
              <option value="current:chinese:di-ye">仅当前页 · 中文稿纸（第一页）</option>
              <option value="current:chinese">仅当前页 · 中文简式（一）</option>
              <option value="current-total:arabic">当前 / 总页 · 阿拉伯（1 / 2）</option>
              <option value="current:arabic">仅当前页 · 阿拉伯（1）</option>
              <option value="current-total:roman">当前 / 总页 · 罗马（I / II）</option>
              <option value="current:roman">仅当前页 · 罗马（I）</option>
              <option value="off">隐藏页码</option>
            </select>
          </div>

          <div class="field">
            <label>导出清晰度</label>
            <div class="btn-group" id="quality-buttons">
              <button type="button" data-quality="standard" class="active">普通档 (2×)</button>
              <button type="button" data-quality="hd">高精档 (3×)</button>
            </div>
          </div>

          <div class="field">
            <label for="title-input">标题（固定在第 1 页）</label>
            <input id="title-input" type="text" />
          </div>

          <div class="field">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 6px;">
              <label for="body-input" style="margin: 0;">正文（中英文混排、空行分节）</label>
              <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                <button type="button" id="load-punct-btn" style="padding: 3px 8px; font-size: 11px;">填充密集标点测试文案</button>
                <button type="button" id="load-grid-btn" style="padding: 3px 8px; font-size: 11px;">填充稿纸测试文案</button>
                <button type="button" id="load-vertical-btn" style="padding: 3px 8px; font-size: 11px;">填充竖排古诗文案</button>
              </div>
            </div>
            <textarea id="body-input" class="body-input"></textarea>
          </div>

          <div class="btn-group">
            <button type="button" id="export-all-btn" class="primary">导出全部 PNG</button>
          </div>
          <div id="export-status" class="meta" style="margin-top: 10px;"></div>
        </div>
      </aside>

      <section>
        <div class="gallery-header">
          <div>
            <strong id="gallery-summary">正在加载字体与插画并排版...</strong>
            <div class="meta" id="engine-meta"></div>
          </div>
        </div>
        <div class="cards-grid" id="cards-grid"></div>
      </section>
    </section>

    <section id="panel-schema" class="hidden">
      <div class="card">
        <h2>1. 固定预设画布比例与两档导出分辨率（ADR-008）</h2>
        <table>
          <thead>
            <tr>
              <th>比例</th>
              <th>典型场景</th>
              <th>逻辑基准 (1×)</th>
              <th>普通档导出 (2×)</th>
              <th>高精档导出 (3×)</th>
            </tr>
          </thead>
          <tbody id="preset-table-body"></tbody>
        </table>
      </div>

      <div class="card">
        <h2>2. TemplateSchema 实时校验台</h2>
        <div class="btn-group" id="sample-buttons" style="margin-bottom: 12px;"></div>
        <div class="grid-2">
          <div>
            <textarea id="schema-editor" class="code-input" spellcheck="false"></textarea>
          </div>
          <div id="validation-output"></div>
        </div>
      </div>
    </section>
  </main>
`;

// --- Studio state ---
let currentTemplate: TemplateSchema = STUDIO_TEMPLATES[0] as TemplateSchema;
let currentRatio: AspectRatioId = currentTemplate.defaultAspectRatio;
let currentQuality: ExportQuality = 'standard';
let currentPagination: 'default' | PaginationStrategy = 'default';
let currentImageMode: ImageModeOverride = 'default';
let currentPageNumberMode: PageNumberOverride = 'default';
let currentGridOverrides: GridStudioOverrides = {
  indentCells: 2,
  englishMode: 'cross-hide',
  hanging: true,
  stampMode: 'cutout',
};
let currentVerticalOverrides: VerticalStudioOverrides = {
  englishOrientation: 'tate-chu-yoko',
  punctuationStyle: 'traditional-center',
  poetryAlign: 'top',
  imageMode: 'overlay',
};
let currentDoc: DocumentRenderIR | null = null;
const imageCache = new Map<string, CanvasImageSource>();
let renderSeq = 0;

const tabStudioBtn = mustQuery<HTMLButtonElement>('#tab-studio');
const tabSchemaBtn = mustQuery<HTMLButtonElement>('#tab-schema');
const panelStudio = mustQuery<HTMLElement>('#panel-studio');
const panelSchema = mustQuery<HTMLElement>('#panel-schema');

const mvpTplButtons = mustQuery<HTMLDivElement>('#mvp-template-buttons');
const ratioButtons = mustQuery<HTMLDivElement>('#ratio-buttons');
const qualityButtons = mustQuery<HTMLDivElement>('#quality-buttons');
const imageModeField = mustQuery<HTMLDivElement>('#image-mode-field');
const imageModeSelect = mustQuery<HTMLSelectElement>('#image-mode-select');
const gridOptionsGroup = mustQuery<HTMLDivElement>('#grid-options-group');
const gridEnglishSelect = mustQuery<HTMLSelectElement>('#grid-english-select');
const gridStampSelect = mustQuery<HTMLSelectElement>('#grid-stamp-select');
const gridIndentBtn = mustQuery<HTMLButtonElement>('#grid-indent-btn');
const gridHangingBtn = mustQuery<HTMLButtonElement>('#grid-hanging-btn');
const verticalOptionsGroup = mustQuery<HTMLDivElement>('#vertical-options-group');
const verticalEnglishSelect = mustQuery<HTMLSelectElement>('#vertical-english-select');
const verticalPunctSelect = mustQuery<HTMLSelectElement>('#vertical-punct-select');
const verticalImageSelect = mustQuery<HTMLSelectElement>('#vertical-image-select');
const verticalAlignBtn = mustQuery<HTMLButtonElement>('#vertical-align-btn');
const paginationSelect = mustQuery<HTMLSelectElement>('#pagination-select');
const pageNumberSelect = mustQuery<HTMLSelectElement>('#page-number-select');
const titleInput = mustQuery<HTMLInputElement>('#title-input');
const bodyInput = mustQuery<HTMLTextAreaElement>('#body-input');
const loadPunctBtn = mustQuery<HTMLButtonElement>('#load-punct-btn');
const loadGridBtn = mustQuery<HTMLButtonElement>('#load-grid-btn');
const loadVerticalBtn = mustQuery<HTMLButtonElement>('#load-vertical-btn');
const exportAllBtn = mustQuery<HTMLButtonElement>('#export-all-btn');
const exportStatusEl = mustQuery<HTMLDivElement>('#export-status');
const gallerySummaryEl = mustQuery<HTMLElement>('#gallery-summary');
const engineMetaEl = mustQuery<HTMLDivElement>('#engine-meta');
const cardsGridEl = mustQuery<HTMLDivElement>('#cards-grid');

titleInput.value = DEFAULT_TITLE;
bodyInput.value = DEFAULT_BODY;

tabStudioBtn.addEventListener('click', () => {
  tabStudioBtn.classList.add('active');
  tabSchemaBtn.classList.remove('active');
  panelStudio.classList.remove('hidden');
  panelSchema.classList.add('hidden');
});

tabSchemaBtn.addEventListener('click', () => {
  tabSchemaBtn.classList.add('active');
  tabStudioBtn.classList.remove('active');
  panelSchema.classList.remove('hidden');
  panelStudio.classList.add('hidden');
});

function isDensePunctPresetActive(): boolean {
  return titleInput.value === DENSE_PUNCT_TITLE && bodyInput.value === DENSE_PUNCT_BODY;
}

function isGridDemoPresetActive(): boolean {
  return titleInput.value === GRID_DEMO_TITLE && bodyInput.value === GRID_DEMO_BODY;
}

function isVerticalDemoPresetActive(): boolean {
  return titleInput.value === VERTICAL_DEMO_TITLE && bodyInput.value === VERTICAL_DEMO_BODY;
}

function syncPunctButtonState(): void {
  const denseActive = isDensePunctPresetActive();
  loadPunctBtn.textContent = denseActive ? '恢复默认测试文案' : '填充密集标点测试文案';
  loadPunctBtn.classList.toggle('active', denseActive);

  const gridActive = isGridDemoPresetActive();
  loadGridBtn.textContent = gridActive ? '恢复默认测试文案' : '填充稿纸测试文案';
  loadGridBtn.classList.toggle('active', gridActive);

  const verticalActive = isVerticalDemoPresetActive();
  loadVerticalBtn.textContent = verticalActive ? '恢复默认测试文案' : '填充竖排古诗文案';
  loadVerticalBtn.classList.toggle('active', verticalActive);
}

loadPunctBtn.addEventListener('click', () => {
  if (isDensePunctPresetActive()) {
    titleInput.value = DEFAULT_TITLE;
    bodyInput.value = DEFAULT_BODY;
  } else {
    titleInput.value = DENSE_PUNCT_TITLE;
    bodyInput.value = DENSE_PUNCT_BODY;
  }
  syncPunctButtonState();
  void renderCardsNow();
});

loadGridBtn.addEventListener('click', () => {
  if (isGridDemoPresetActive()) {
    titleInput.value = DEFAULT_TITLE;
    bodyInput.value = DEFAULT_BODY;
  } else {
    titleInput.value = GRID_DEMO_TITLE;
    bodyInput.value = GRID_DEMO_BODY;
  }
  syncPunctButtonState();
  void renderCardsNow();
});

loadVerticalBtn.addEventListener('click', () => {
  if (isVerticalDemoPresetActive()) {
    titleInput.value = DEFAULT_TITLE;
    bodyInput.value = DEFAULT_BODY;
  } else {
    titleInput.value = VERTICAL_DEMO_TITLE;
    bodyInput.value = VERTICAL_DEMO_BODY;
  }
  syncPunctButtonState();
  void renderCardsNow();
});

syncPunctButtonState();

function syncModeSpecificControls(): void {
  const mode = currentTemplate.bodyLayout.mode;
  imageModeField.classList.toggle('hidden', mode !== 'horizontal');
  gridOptionsGroup.classList.toggle('hidden', mode !== 'grid');
  verticalOptionsGroup.classList.toggle('hidden', mode !== 'vertical');
}

function renderTemplateControls(): void {
  mvpTplButtons.innerHTML = STUDIO_TEMPLATES.map(
    (tpl) =>
      `<button type="button" data-tpl="${tpl.id}" class="${tpl.id === currentTemplate.id ? 'active' : ''}">${escapeHtml(tpl.name)}</button>`,
  ).join('');

  for (const btn of mvpTplButtons.querySelectorAll<HTMLButtonElement>('button')) {
    btn.addEventListener('click', () => {
      const next = STUDIO_TEMPLATES.find((t) => t.id === btn.dataset.tpl);
      if (!next) return;
      currentTemplate = next;
      if (!currentTemplate.supportedAspectRatios.includes(currentRatio)) {
        currentRatio = currentTemplate.defaultAspectRatio;
      }
      renderTemplateControls();
      renderRatioControls();
      syncModeSpecificControls();
      void scheduleRender();
    });
  }
}

function renderRatioControls(): void {
  ratioButtons.innerHTML = currentTemplate.supportedAspectRatios
    .map((ratio) => {
      const dims = getExportDimensions(ratio, currentQuality);
      return `<button type="button" data-ratio="${ratio}" class="${ratio === currentRatio ? 'active' : ''}">${ratio} (${dims.width}×${dims.height})</button>`;
    })
    .join('');

  for (const btn of ratioButtons.querySelectorAll<HTMLButtonElement>('button')) {
    btn.addEventListener('click', () => {
      const ratio = btn.dataset.ratio as AspectRatioId | undefined;
      if (!ratio) return;
      currentRatio = ratio;
      renderRatioControls();
      void scheduleRender();
    });
  }
}

for (const btn of qualityButtons.querySelectorAll<HTMLButtonElement>('button')) {
  btn.addEventListener('click', () => {
    const q = btn.dataset.quality as ExportQuality | undefined;
    if (!q) return;
    currentQuality = q;
    for (const b of qualityButtons.querySelectorAll<HTMLButtonElement>('button')) {
      b.classList.toggle('active', b.dataset.quality === currentQuality);
    }
    renderRatioControls();
    updateGallerySummary();
  });
}

imageModeSelect.addEventListener('change', () => {
  currentImageMode = imageModeSelect.value as ImageModeOverride;
  void renderCardsNow();
});

paginationSelect.addEventListener('change', () => {
  currentPagination = paginationSelect.value as 'default' | PaginationStrategy;
  void scheduleRender();
});

pageNumberSelect.addEventListener('change', () => {
  currentPageNumberMode = pageNumberSelect.value as PageNumberOverride;
  void renderCardsNow();
});

gridEnglishSelect.addEventListener('change', () => {
  currentGridOverrides = {
    ...currentGridOverrides,
    englishMode: gridEnglishSelect.value as GridEnglishOverride,
  };
  void renderCardsNow();
});

gridIndentBtn.addEventListener('click', () => {
  const nextIndent = currentGridOverrides.indentCells === 2 ? 0 : 2;
  currentGridOverrides = { ...currentGridOverrides, indentCells: nextIndent };
  gridIndentBtn.classList.toggle('active', nextIndent > 0);
  void renderCardsNow();
});

gridHangingBtn.addEventListener('click', () => {
  const next = !currentGridOverrides.hanging;
  currentGridOverrides = { ...currentGridOverrides, hanging: next };
  gridHangingBtn.classList.toggle('active', next);
  void renderCardsNow();
});

gridStampSelect.addEventListener('change', () => {
  currentGridOverrides = {
    ...currentGridOverrides,
    stampMode: gridStampSelect.value as GridStampMode,
  };
  void renderCardsNow();
});

verticalEnglishSelect.addEventListener('change', () => {
  currentVerticalOverrides = {
    ...currentVerticalOverrides,
    englishOrientation: verticalEnglishSelect.value as VerticalEnglishOrientation,
  };
  void renderCardsNow();
});

verticalPunctSelect.addEventListener('change', () => {
  currentVerticalOverrides = {
    ...currentVerticalOverrides,
    punctuationStyle: verticalPunctSelect.value as VerticalPunctuationStyle,
  };
  void renderCardsNow();
});

verticalImageSelect.addEventListener('change', () => {
  currentVerticalOverrides = {
    ...currentVerticalOverrides,
    imageMode: verticalImageSelect.value as VerticalImageMode,
  };
  void renderCardsNow();
});

verticalAlignBtn.addEventListener('click', () => {
  const nextAlign = currentVerticalOverrides.poetryAlign === 'center' ? 'top' : 'center';
  currentVerticalOverrides = { ...currentVerticalOverrides, poetryAlign: nextAlign };
  verticalAlignBtn.classList.toggle('active', nextAlign === 'center');
  void renderCardsNow();
});

function updateGallerySummary(): void {
  if (!currentDoc) return;
  const dims = getExportDimensions(currentRatio, currentQuality);
  const strategy =
    currentPagination === 'default' ? currentTemplate.pagination.strategy : currentPagination;
  gallerySummaryEl.textContent = `共生成 ${currentDoc.pages.length} 张卡片 · 导出规格 ${dims.width} × ${dims.height} (${currentQuality === 'hd' ? '高精 3×' : '普通 2×'})`;
  if (currentTemplate.bodyLayout.mode === 'grid') {
    engineMetaEl.textContent = `引擎：GridLayouter (原稿用纸) + Canvas 2D · 分页：${strategy} · 英文：${currentGridOverrides.englishMode} · 挂出：${currentGridOverrides.hanging ? '开' : '关'} · 模板：${currentTemplate.name}`;
  } else if (currentTemplate.bodyLayout.mode === 'vertical') {
    engineMetaEl.textContent = `引擎：VerticalLayouter (vertical-rl) + Canvas 2D · 分页：${strategy} · 英文：${currentVerticalOverrides.englishOrientation} · 标点：${currentVerticalOverrides.punctuationStyle} · 模板：${currentTemplate.name}`;
  } else {
    engineMetaEl.textContent = `引擎：${canUsePretextInRuntime() ? '@chenglou/pretext + Canvas 2D' : 'Measurer Fallback'} · 分页：${strategy} · 图文：${currentImageMode} · 模板：${currentTemplate.name}`;
  }
}

async function renderCardsNow(): Promise<void> {
  const seq = ++renderSeq;
  const titleText = titleInput.value;
  const bodyText = bodyInput.value;
  const effectiveTemplate = buildEffectiveTemplate(
    currentTemplate,
    currentRatio,
    currentImageMode,
    currentPageNumberMode,
    currentGridOverrides,
    currentVerticalOverrides,
  );

  const fontRequests = collectTemplateFontRequests(
    effectiveTemplate,
    currentRatio,
    titleText,
    bodyText,
  );
  await ensureFontsLoaded(fontRequests);
  if (seq !== renderSeq) return;

  const doc = layoutDocument({
    template: effectiveTemplate,
    aspectRatio: currentRatio,
    title: titleText,
    body: bodyText,
    paginationOverride: currentPagination === 'default' ? undefined : currentPagination,
  });

  const imageUrls = collectDocumentImageUrls(doc);
  const loadedImages = await loadImageMap(imageUrls, imageCache);
  for (const [k, v] of loadedImages) {
    imageCache.set(k, v);
  }
  if (seq !== renderSeq) return;

  currentDoc = doc;
  updateGallerySummary();

  cardsGridEl.innerHTML = '';
  const exportDims = getExportDimensions(currentRatio, currentQuality);

  for (const page of doc.pages) {
    const card = document.createElement('div');
    card.className = 'preview-card';
    card.dataset.pageIndex = String(page.pageIndex);

    const canvas = document.createElement('canvas');
    renderPageToCanvas(page, canvas, { scale: 2, images: imageCache });

    const footer = document.createElement('div');
    footer.className = 'preview-card-footer';
    footer.innerHTML = `<span>第 ${page.pageIndex + 1} / ${page.totalPages} 页 · ${exportDims.width}×${exportDims.height}</span>`;

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.textContent = '下载 PNG';
    dlBtn.addEventListener('click', async () => {
      const singleDoc: DocumentRenderIR = { ...doc, pages: [page] };
      const [exported] = await exportDocumentToBlobs(singleDoc, {
        quality: currentQuality,
        format: 'image/png',
        filenamePrefix: `xiaozhitou-${effectiveTemplate.id}-${currentRatio.replace(':', 'x')}`,
        images: imageCache,
      });
      if (exported) {
        triggerBlobDownload(exported.blob, exported.filename);
      }
    });

    footer.appendChild(dlBtn);
    card.appendChild(canvas);
    card.appendChild(footer);
    cardsGridEl.appendChild(card);
  }
}

let debounceTimer: number | undefined;
function scheduleRender(): void {
  if (debounceTimer !== undefined) {
    window.clearTimeout(debounceTimer);
  }
  debounceTimer = window.setTimeout(() => {
    void renderCardsNow();
  }, 80);
}

function handleTextInput(): void {
  syncPunctButtonState();
  scheduleRender();
}

titleInput.addEventListener('input', handleTextInput);
bodyInput.addEventListener('input', handleTextInput);

declare global {
  interface Window {
    __xiaozhitouExportBlobs?: (quality?: ExportQuality) => Promise<ExportedPageBlob[]>;
  }
}

window.__xiaozhitouExportBlobs = async (quality?: ExportQuality) => {
  if (!currentDoc) {
    await renderCardsNow();
  }
  if (!currentDoc) throw new Error('No document laid out.');
  return exportDocumentToBlobs(currentDoc, {
    quality: quality ?? currentQuality,
    format: 'image/png',
    filenamePrefix: `xiaozhitou-${currentTemplate.id}-${currentRatio.replace(':', 'x')}`,
    images: imageCache,
  });
};

exportAllBtn.addEventListener('click', async () => {
  if (!currentDoc) return;
  exportAllBtn.disabled = true;
  exportStatusEl.textContent = '正在串行渲染高清卡片...';
  try {
    const pages = await exportDocumentToBlobs(currentDoc, {
      quality: currentQuality,
      format: 'image/png',
      filenamePrefix: `xiaozhitou-${currentTemplate.id}-${currentRatio.replace(':', 'x')}`,
      images: imageCache,
    });
    let totalBytes = 0;
    for (const p of pages) {
      totalBytes += p.blob.size;
      triggerBlobDownload(p.blob, p.filename);
    }
    const first = pages[0];
    exportStatusEl.textContent = `已导出 ${pages.length} 张 PNG（${first?.width}×${first?.height}，共 ${(totalBytes / 1024).toFixed(1)} KB）`;
  } catch (err) {
    exportStatusEl.textContent = `导出失败：${err instanceof Error ? err.message : String(err)}`;
  } finally {
    exportAllBtn.disabled = false;
  }
});

// --- Schema Inspector Tab ---
const presetTableBody = mustQuery<HTMLTableSectionElement>('#preset-table-body');
presetTableBody.innerHTML = CANVAS_ASPECT_RATIOS.map((ratio) => {
  const preset = CANVAS_PRESETS[ratio];
  const hdMb = (estimateRgbaBytes(ratio, 'hd') / (1024 * 1024)).toFixed(2);
  return `
    <tr>
      <td><strong>${preset.id}</strong></td>
      <td>${escapeHtml(preset.description)}</td>
      <td>${preset.logical.width} × ${preset.logical.height}</td>
      <td>${preset.standard.width} × ${preset.standard.height}</td>
      <td>${preset.hd.width} × ${preset.hd.height} <span class="meta">(~${hdMb} MB)</span></td>
    </tr>
  `;
}).join('');

const sampleButtonsEl = mustQuery<HTMLDivElement>('#sample-buttons');
const schemaEditorEl = mustQuery<HTMLTextAreaElement>('#schema-editor');
const validationOutputEl = mustQuery<HTMLDivElement>('#validation-output');
let activeSampleId = SAMPLE_TEMPLATES[0]?.id ?? '';

function runSchemaValidation(rawJson: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    validationOutputEl.innerHTML = `
      <div class="status fail">JSON 语法错误</div>
      <p class="meta">${escapeHtml(err instanceof Error ? err.message : String(err))}</p>
    `;
    return;
  }

  const result = validateTemplateSchema(parsed);
  if (result.ok) {
    const tpl = result.value;
    const defaultLayout = tpl.layouts[tpl.defaultAspectRatio];
    const patternSummary = tpl.paperPattern
      ? `${tpl.paperPattern.pattern.type}（默认区域: ${tpl.paperPattern.region}${defaultLayout?.paperPatternRegion ? ' + 比例自定义 Rect' : ''}，避让前景图: ${tpl.paperPattern.avoidForegroundImages !== false ? '是' : '否'}）`
      : '无';
    validationOutputEl.innerHTML = `
      <div class="status pass">校验通过（TemplateSchema v${tpl.schemaVersion}）</div>
      <ul class="issue-list">
        <li><strong>模板 ID：</strong>${escapeHtml(tpl.id)}</li>
        <li><strong>名称：</strong>${escapeHtml(tpl.name)}</li>
        <li><strong>正文主引擎：</strong><code>${tpl.bodyLayout.mode}</code></li>
        <li><strong>默认比例底纹：</strong>${escapeHtml(patternSummary)}</li>
        <li><strong>支持比例子集：</strong>${tpl.supportedAspectRatios.join(', ')}（默认 ${tpl.defaultAspectRatio}）</li>
        <li><strong>分页策略：</strong><code>${tpl.pagination.strategy}</code></li>
        <li><strong>字体配置：</strong>CJK [${tpl.fonts.cjk.join(', ')}] · Latin [${tpl.fonts.latin.join(', ')}]</li>
      </ul>
    `;
  } else {
    const items = result.errors
      .map(
        (issue) =>
          `<li><code>[${escapeHtml(issue.code)}]</code> <strong>${escapeHtml(issue.path)}</strong>: ${escapeHtml(issue.message)}</li>`,
      )
      .join('');
    validationOutputEl.innerHTML = `
      <div class="status fail">校验失败（共 ${result.errors.length} 项违规）</div>
      <ul class="issue-list">${items}</ul>
    `;
  }
}

function renderSampleButtons(): void {
  sampleButtonsEl.innerHTML = SAMPLE_TEMPLATES.map(
    (tpl) =>
      `<button type="button" data-id="${tpl.id}" class="${tpl.id === activeSampleId ? 'active' : ''}">${escapeHtml(tpl.name)} (${tpl.bodyLayout.mode})</button>`,
  ).join('');

  for (const btn of sampleButtonsEl.querySelectorAll<HTMLButtonElement>('button')) {
    btn.addEventListener('click', () => {
      const target = SAMPLE_TEMPLATES.find((t) => t.id === btn.dataset.id);
      if (!target) return;
      activeSampleId = target.id;
      schemaEditorEl.value = JSON.stringify(target, null, 2);
      renderSampleButtons();
      runSchemaValidation(schemaEditorEl.value);
    });
  }
}

if (SAMPLE_TEMPLATES[0]) {
  schemaEditorEl.value = JSON.stringify(SAMPLE_TEMPLATES[0], null, 2);
  schemaEditorEl.addEventListener('input', () => runSchemaValidation(schemaEditorEl.value));
  renderSampleButtons();
  runSchemaValidation(schemaEditorEl.value);
}

// Initial studio render
renderTemplateControls();
renderRatioControls();
syncModeSpecificControls();
void renderCardsNow();
