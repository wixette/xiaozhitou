// SPDX-License-Identifier: Apache-2.0

import {
  CANVAS_ASPECT_RATIOS,
  CANVAS_PRESETS,
  estimateRgbaBytes,
  SAMPLE_TEMPLATES,
  validateTemplateSchema,
} from '@xiaozhitou/core';
import './style.css';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderPresetRows(): string {
  return CANVAS_ASPECT_RATIOS.map((ratio) => {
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
}

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) {
  throw new Error('Root #app element not found.');
}

const initialTemplate = SAMPLE_TEMPLATES[0];
if (!initialTemplate) {
  throw new Error('Expected at least one sample template.');
}

app.innerHTML = `
  <main class="container">
    <header>
      <div>
        <h1>小纸头 <span class="badge">v0.0.1 Pre-release</span></h1>
        <p class="subtitle">纯静态 Web 校验壳层 · 验证 CanvasPreset（ADR-008）与 TemplateSchema 实时约束</p>
      </div>
      <div class="meta">Apache-2.0 · @xiaozhitou/core</div>
    </header>

    <section class="card">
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
        <tbody>
          ${renderPresetRows()}
        </tbody>
      </table>
    </section>

    <section class="card">
      <h2>2. TemplateSchema 实时校验台（可切换样例或直接修改 JSON 测试 ADR 规则）</h2>
      <div class="toolbar" id="sample-buttons"></div>
      <div class="grid-2">
        <div>
          <textarea id="schema-editor" spellcheck="false"></textarea>
        </div>
        <div id="validation-output"></div>
      </div>
    </section>
  </main>
`;

const buttonsEl = document.querySelector<HTMLDivElement>('#sample-buttons');
const editorEl = document.querySelector<HTMLTextAreaElement>('#schema-editor');
const outputEl = document.querySelector<HTMLDivElement>('#validation-output');

if (!buttonsEl || !editorEl || !outputEl) {
  throw new Error('Required workbench elements missing.');
}

let activeId = initialTemplate.id;

function runValidation(rawJson: string): void {
  if (!outputEl) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    outputEl.innerHTML = `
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
    outputEl.innerHTML = `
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
    outputEl.innerHTML = `
      <div class="status fail">校验失败（共 ${result.errors.length} 项违规）</div>
      <ul class="issue-list">${items}</ul>
    `;
  }
}

function renderButtons(): void {
  if (!buttonsEl) return;
  buttonsEl.innerHTML = SAMPLE_TEMPLATES.map(
    (tpl) =>
      `<button type="button" data-id="${tpl.id}" class="${tpl.id === activeId ? 'active' : ''}">${escapeHtml(tpl.name)} (${tpl.bodyLayout.mode})</button>`,
  ).join('');

  for (const btn of buttonsEl.querySelectorAll<HTMLButtonElement>('button')) {
    btn.addEventListener('click', () => {
      const target = SAMPLE_TEMPLATES.find((t) => t.id === btn.dataset.id);
      if (!target || !editorEl) return;
      activeId = target.id;
      editorEl.value = JSON.stringify(target, null, 2);
      renderButtons();
      runValidation(editorEl.value);
    });
  }
}

editorEl.value = JSON.stringify(initialTemplate, null, 2);
editorEl.addEventListener('input', () => runValidation(editorEl.value));
renderButtons();
runValidation(editorEl.value);
