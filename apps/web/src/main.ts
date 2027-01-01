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
  collectTemplateFontRequests,
  type DocumentRenderIR,
  type ExportedPageBlob,
  type ExportQuality,
  ensureFontsLoaded,
  estimateRgbaBytes,
  exportDocumentToBlobs,
  getExportDimensions,
  layoutDocument,
  type PaginationStrategy,
  renderPageToCanvas,
  SAMPLE_EDITORIAL_HORIZONTAL,
  SAMPLE_NOTEBOOK_RULED,
  SAMPLE_TEMPLATES,
  type TemplateSchema,
  validateTemplateSchema,
} from '@xiaozhitou/core';
import './style.css';

const MVP_TEMPLATES: readonly TemplateSchema[] = [
  SAMPLE_NOTEBOOK_RULED,
  SAMPLE_EDITORIAL_HORIZONTAL,
];

const DEFAULT_TITLE = '小纸头 · 中西文轻排版卡片';
const DEFAULT_BODY = `欢迎使用小纸头（xiaozhitou）v0.0.2 MVP！这是一个纯静态、零后端依赖的中西文图文卡片排版引擎，专为小红书、Instagram 与微信朋友圈的多图分享而设计。

在底层架构上，我们用 @chenglou/pretext 结合浏览器原生 Canvas 2D 测量作为排版真相源，让中文字体（如思源宋体 Noto Serif SC、霞鹜文楷 LXGW WenKai）与西文字体（Lora / Inter）在同一行里自然混排，并自动插入克制的中西文视觉间距。

所有排版计算都在固定的 1× 逻辑坐标系中一次性完成，产出声明式 PageRenderIR；导出时再按 2×（普通，如 1080×1440）或 3×（高精，如 1620×2160）倍率串行复用单张离屏 Canvas 渲染，确保预览与高清出图 100% 像素一致。

你可以尝试切换右侧的画布比例（3:4、4:5、1:1），切换「满页 / 段落边界 / 诗歌按节」三种确定性分页策略，或点击导出按钮直接下载多张高清 PNG 图片。

接下来的 v0.0.3 ~ v0.0.6 里程碑将陆续上线贴边单侧绕图、中文稿纸英文跨格、繁体竖排古诗与单行曲线标题，敬请期待！`;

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

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) {
  throw new Error('Root #app element not found.');
}

app.innerHTML = `
  <main class="container">
    <header>
      <div>
        <h1>小纸头 <span class="badge">v0.0.2 MVP</span></h1>
        <p class="subtitle">端到端最小闭环 · Intl.Segmenter + @chenglou/pretext + 分片 WebFont + Canvas 2D 高清多图导出</p>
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
            <label>模板（v0.0.2 横排与横线本）</label>
            <div class="btn-group" id="mvp-template-buttons"></div>
          </div>

          <div class="field">
            <label>画布比例（当前模板支持子集）</label>
            <div class="btn-group" id="ratio-buttons"></div>
          </div>

          <div class="field">
            <label for="pagination-select">分页策略</label>
            <select id="pagination-select">
              <option value="default">遵循模板默认策略</option>
              <option value="greedy">满页分页（带孤行/寡行保护）</option>
              <option value="paragraph">段落边界分页</option>
              <option value="stanza">诗歌按节分页（空行分节）</option>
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
            <label for="body-input">正文（支持中英文混排、换行分段、空行分节）</label>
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
            <strong id="gallery-summary">正在加载字体并排版...</strong>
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
let currentTemplate: TemplateSchema = MVP_TEMPLATES[0] as TemplateSchema;
let currentRatio: AspectRatioId = currentTemplate.defaultAspectRatio;
let currentQuality: ExportQuality = 'standard';
let currentPagination: 'default' | PaginationStrategy = 'default';
let currentDoc: DocumentRenderIR | null = null;
let renderSeq = 0;

function mustQuery<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Required element not found: ${selector}`);
  return el;
}

const tabStudioBtn = mustQuery<HTMLButtonElement>('#tab-studio');
const tabSchemaBtn = mustQuery<HTMLButtonElement>('#tab-schema');
const panelStudio = mustQuery<HTMLElement>('#panel-studio');
const panelSchema = mustQuery<HTMLElement>('#panel-schema');

const mvpTplButtons = mustQuery<HTMLDivElement>('#mvp-template-buttons');
const ratioButtons = mustQuery<HTMLDivElement>('#ratio-buttons');
const qualityButtons = mustQuery<HTMLDivElement>('#quality-buttons');
const paginationSelect = mustQuery<HTMLSelectElement>('#pagination-select');
const titleInput = mustQuery<HTMLInputElement>('#title-input');
const bodyInput = mustQuery<HTMLTextAreaElement>('#body-input');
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

function renderTemplateControls(): void {
  mvpTplButtons.innerHTML = MVP_TEMPLATES.map(
    (tpl) =>
      `<button type="button" data-tpl="${tpl.id}" class="${tpl.id === currentTemplate.id ? 'active' : ''}">${escapeHtml(tpl.name)}</button>`,
  ).join('');

  for (const btn of mvpTplButtons.querySelectorAll<HTMLButtonElement>('button')) {
    btn.addEventListener('click', () => {
      const next = MVP_TEMPLATES.find((t) => t.id === btn.dataset.tpl);
      if (!next) return;
      currentTemplate = next;
      if (!currentTemplate.supportedAspectRatios.includes(currentRatio)) {
        currentRatio = currentTemplate.defaultAspectRatio;
      }
      renderTemplateControls();
      renderRatioControls();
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

paginationSelect.addEventListener('change', () => {
  currentPagination = paginationSelect.value as 'default' | PaginationStrategy;
  void scheduleRender();
});

function updateGallerySummary(): void {
  if (!currentDoc) return;
  const dims = getExportDimensions(currentRatio, currentQuality);
  const strategy =
    currentPagination === 'default' ? currentTemplate.pagination.strategy : currentPagination;
  gallerySummaryEl.textContent = `共生成 ${currentDoc.pages.length} 张卡片 · 导出规格 ${dims.width} × ${dims.height} (${currentQuality === 'hd' ? '高精 3×' : '普通 2×'})`;
  engineMetaEl.textContent = `引擎：${canUsePretextInRuntime() ? '@chenglou/pretext + Canvas 2D' : 'Measurer Fallback'} · 分页：${strategy} · 模板：${currentTemplate.name}`;
}

async function renderCardsNow(): Promise<void> {
  const seq = ++renderSeq;
  const titleText = titleInput.value;
  const bodyText = bodyInput.value;

  const fontRequests = collectTemplateFontRequests(
    currentTemplate,
    currentRatio,
    titleText,
    bodyText,
  );
  await ensureFontsLoaded(fontRequests);
  if (seq !== renderSeq) return;

  const doc = layoutDocument({
    template: currentTemplate,
    aspectRatio: currentRatio,
    title: titleText,
    body: bodyText,
    paginationOverride: currentPagination === 'default' ? undefined : currentPagination,
  });
  currentDoc = doc;
  updateGallerySummary();

  cardsGridEl.innerHTML = '';
  const exportDims = getExportDimensions(currentRatio, currentQuality);

  for (const page of doc.pages) {
    const card = document.createElement('div');
    card.className = 'preview-card';
    card.dataset.pageIndex = String(page.pageIndex);

    const canvas = document.createElement('canvas');
    renderPageToCanvas(page, canvas, { scale: 2 });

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
        filenamePrefix: `xiaozhitou-${currentTemplate.id}-${currentRatio.replace(':', 'x')}`,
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

titleInput.addEventListener('input', scheduleRender);
bodyInput.addEventListener('input', scheduleRender);

// Expose deterministic export helper on window for Playwright smoke verification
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

// --- Schema Inspector Tab (v0.0.1 preserved) ---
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
    const patternSummary = defaultLayout?.paperPattern
      ? `${defaultLayout.paperPattern.pattern.type}（区域: ${typeof defaultLayout.paperPattern.region === 'string' ? defaultLayout.paperPattern.region : 'custom rect'}，避让前景图: ${defaultLayout.paperPattern.avoidForegroundImages !== false ? '是' : '否'}）`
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
void renderCardsNow();
