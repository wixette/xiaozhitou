# 小纸头（xiaozhitou）开发方式、发布规范与里程碑计划

> **适用范围**：`xiaozhitou` 仓库全部代码、模板资源、字体分片与静态应用发布流程  
> **版本策略**：研发期按里程碑发布 Pre-release（`v0.0.1`, `v0.0.2`, ... → `v1.0.0-rc.1`），全部规划能力完备并通过全端真机验收后正式发布 **`v1.0.0`**

---

## 1. 研发方式与工程工作流

### 1.1 分支管理模型（轻量里程碑分支流）

```text
main (始终可构建、CI 全绿、仅通过 PR 合并，受保护分支)
  ├── dev-v0.0.1  ──[PR + CI + 验收]──▶ merge to main ──▶ tag v0.0.1 (Pre-release)
  ├── dev-v0.0.2  ──[PR + CI + 验收]──▶ merge to main ──▶ tag v0.0.2 (Pre-release)
  └── ...
  └── dev-v1.0.0  ──[PR + CI + 真机验收]──▶ merge to main ──▶ tag v1.0.0-rc.1 ──▶ v1.0.0 (Release)
```

- **`main` 分支**：唯一发布源分支，始终保持可编译、CI 全绿、随时可部署状态。建议在 GitHub 开启分支保护（禁止直接 `push`，要求 PR 与 CI 通过）。
- **里程碑开发分支（`dev-v0.0.x`）**：每个里程碑从最新 `main` 拉出独立开发分支（如 `dev-v0.0.1`），开发与日常迭代在分支上进行；里程碑达标后向 `main` 提交 PR（推荐 **Squash and merge** 或干净的 Rebase 历史）。
- **协作扩展分支**：若同一里程碑有多人或并行特性开发，可从当前 `dev-v0.0.x` 拉出短生命周期分支（如 `feat/grid-layouter`、`fix/vertical-punct`），合回 `dev-v0.0.x`。

### 1.2 Commit 规范

统一遵循 **Conventional Commits**，便于自动生成 `CHANGELOG.md` 与 GitHub Release Notes：

- `feat:` 新功能（如 `feat(core): implement vertical punctuation mapping`）
- `fix:` 缺陷修复
- `docs:` 文档与规范更新
- `test:` 单元测试、集成测试与视觉样张用例
- `refactor:` 不改变外部行为的重构
- `ci:` GitHub Actions 与构建发布脚本
- `chore:` 依赖、配置、格式化等杂务

### 1.3 测试与可验证性策略（面向排版引擎）

每个里程碑都必须同时满足**自动化测试（CI）**与**人工可直观验证**两项要求：

1. **核心算法单元测试（Vitest）**：
   - 将字体测量抽象为 `FontMeasurer` 接口，在 Node.js 单测中注入确定性 `MockFontMeasurer`（精确控制中英文字符宽高与基线），实现毫秒级、跨操作系统 100% 确定性的排版逻辑测试。
   - 覆盖重点：中西文分词、避头尾禁则、单侧障碍物区间减法、稿纸跨格分配、竖排标点映射、英文侧排/纵中横坐标、曲线弧长采样、3 种分页边界。
   - 对 `PageRenderIR` 输出结构启用快照测试（Snapshot Test），防止重构引入隐性版式回退。
2. **静态构建与端到端冒烟验证（CI）**：
   - 从具备 Canvas 渲染能力的里程碑起，引入无头浏览器（Playwright）冒烟测试：校验核心模板渲染无控制台报错、Canvas 导出非空白 PNG、尺寸精确匹配 `2× / 3×` 预设。
3. **命令行 / 界面手工验收**：
   - 早期内核里程碑：提供命令行验收脚本（如 `pnpm verify:sample`），读取测试文案输出可读的布局报告 / SVG 调试图或本地预览页面。
   - 有 UI 里程碑后：通过 `pnpm dev` 或部署后的静态预览站，输入典型中文/中西混排/繁诗/超长段落文案，肉眼检查字形、标点、绕图、分页及导出的 PNG 清晰度。

### 1.4 CI 自动化流水线（GitHub Actions）

所有推向 `dev-*` 分支及针对 `main` 的 PR 均自动触发 CI，必须全部通过：

| 检查项 | 执行内容 | 目的 |
|---|---|---|
| **Typecheck** | `tsc --noEmit` | 保证排版坐标、Schema、IR 强类型零错误 |
| **Lint & Format** | Biome / ESLint | 保持统一代码风格与基础静态分析 |
| **Unit Tests** | `vitest run --coverage` | 核心排版模块（`packages/core`）逻辑验证与核心覆盖率保障（目标 ≥ 80%） |
| **Static Build** | `vite build` | 验证纯静态产物可正常构建且无打包错误 |
| **License Audit** | 依赖与资产合规检查 | 防止误引入不兼容 Apache 2.0 的强传染协议依赖（如 GPL） |
| **Smoke E2E** *(v0.0.2+)* | Playwright 渲染导出验证 | 验证真实浏览器环境 Canvas 渲染与图片导出无异常 |

当 `main` 上推送 `v*` 标签时，由 Release Workflow 自动执行构建并创建/上传纯静态发布包至 GitHub Release Assets（可选同步更新 GitHub Pages 在线 Demo）。

---

## 2. 开源合规与许可证要求（Apache 2.0）

由于本项目既包含代码，又包含**内置中英文字体分片与模板预设图片**，开源合规需按三类资产分别严控：

### 2.1 代码合规
- 根目录保留完整的 **`LICENSE`（Apache License 2.0）** 与 **`NOTICE`** 文件。
- 所有 `package.json` 明确声明 `"license": "Apache-2.0"`。
- 第三方 npm 依赖须选用与 Apache 2.0 兼容的宽松开源协议（MIT、Apache 2.0、BSD-2/3-Clause、ISC 等），**禁止引入 GPL / AGPL 等强传染协议依赖**。

### 2.2 字体与图片素材合规（重点红线）
- **内置字体**：仅允许纳入明确允许免费商用、允许子集切分与二次分发的开源字体（如 **SIL OFL 1.1**、**Apache 2.0** 协议的思源系列、霞鹜文楷、得意黑、Inter、Lora 等）；**严禁**将任何商业闭源字体或系统提取字体提交至仓库。
- **模板预设图片**：必须为项目原创（按 Apache 2.0 / CC0 发布）或明确采用 **CC0 / 免费可商用且允许再分发** 的开源素材。
- **署名台账**：仓库根目录或 `assets/` 下维护 **`THIRD_PARTY_LICENSES.md`**，逐项记录每个内置字体与图片资源的名称、原作者、原始链接及许可证原文链接。

### 2.3 开源社区标准文件清单
在正式发布 `v1.0.0` 前逐步补齐以下仓库标准文件：
- `LICENSE`（已存在，Apache 2.0）& `NOTICE`
- `README.md`（项目介绍、特性截图、在线 Demo、本地运行、快速集成与模板扩展指引）
- `CHANGELOG.md`（按版本记录变更，遵循 Keep a Changelog 规范）
- `CONTRIBUTING.md`（环境搭建、开发工作流、提交规范、新增模板投稿指南）
- `THIRD_PARTY_LICENSES.md`（内置字体与图片素材授权清单）
- `.github/PULL_REQUEST_TEMPLATE.md` 与 `.github/ISSUE_TEMPLATE/`

---

## 3. Merge 到 `main` 并发布 Release 的标准准入清单（Release Gate）

每次将里程碑分支合并至 `main` 并发布 `v0.0.x`（Pre-release）或 `v1.0.0`（正式版），必须逐条确认：

- [ ] **目标达成**：当前里程碑承诺的核心功能全部完成，未留半成品开关或死代码。
- [ ] **分支同步**：开发分支已同步最新 `main`，无合并冲突。
- [ ] **CI 全绿**：PR 页面上 Typecheck、Lint、Unit Tests、Static Build、License Audit（及 E2E）全部通过。
- [ ] **手工验收记录**：在 PR 描述中附上命令行输出摘要或关键模板的导出样张截图，确认视觉效果达标。
- [ ] **文档与版本号同步**：
  - 若需求边界、架构决策或模板 Schema 有变动，已同步更新 `docs/`；
  - 已更新 `package.json` 版本号与 `CHANGELOG.md` 对应条目；
  - 新增字体/图片已登记到 `THIRD_PARTY_LICENSES.md`。
- [ ] **合规打标与发布**：
  1. PR 合并至 `main`；
  2. 在 `main` 最新提交上创建带注释 Tag：`git tag -a v0.0.x -m "Release v0.0.x"` 并推送；
  3. 发布 GitHub Release：
     - `v0.0.x` 与 `v1.0.0-rc.x` **必须勾选 `Set as a pre-release`**；
     - Release Notes 包含：本版本新增能力、手工验证方式、已知限制与下阶段预告；
     - 附带纯静态构建产物压缩包（`xiaozhitou-static-v0.0.x.zip`）或在线 Demo 地址。

---

## 4. 项目里程碑规划（`v0.0.1` → `v1.0.0`）

每个里程碑控制在 **聚焦、可独立验收、风险前置** 的粒度：

| 里程碑版本 | 发布类型 | 核心交付目标 | 单测 & CI 覆盖重点 | 手工验证方式 |
|---|---|---|---|---|
| **`v0.0.1`** | Pre-release | **基线与工程骨架**<br>- 需求文档、技术架构文档、开发路线图归档<br>- 初始化 Monorepo/分层工程（`packages/core` + `apps/web`）、TypeScript + Vite + Vitest + Lint<br>- 定义 `CanvasPreset`（5 组比例 + 2×/3×）、`TemplateSchema`、`PageRenderIR` 核心类型与校验器<br>- 搭建 GitHub Actions CI 基础流水线与 `NOTICE` / `CHANGELOG.md` | Schema 校验单测（合法/非法模板、比例子集检查）、CI 全流程跑通 | 命令行运行 `pnpm test`、`pnpm build` 及 Schema 校验 CLI 示例 |
| **`v0.0.2`** | Pre-release | **端到端最小闭环（MVP）**<br>- Stage 1：原生 `Intl.Segmenter` 中西文脚本分词器<br>- Stage 2：`cn-font-split` 接入首批 2 套开源中文字体 + 2 套英文字体分片；实现 `document.fonts.load` 就绪保证与度量缓存<br>- Stage 3：接入 `@chenglou/pretext`（含 `rich-inline`）实现横排断行 + 3 种确定性分页<br>- Stage 4：原生 Canvas 2D 渲染器 + 普通(`2×`)/高精(`3×`)多图导出 | 分词器单测、Mock 度量下的横排断行与 3 种分页边界单测、Playwright 渲染导出冒烟测试 | 极简调试 Web 页面输入中英文长文，选择 3:4 / 1:1 模板实时预览并导出多张高清 PNG |
| **`v0.0.3`** | Pre-release | **横排图文绕排与中文出版级微调**<br>- 实现前景图单侧障碍物（矩形/圆形/凸多边形）区间减法绕排（`wrap`）、跳过整行（`skip`）、文字覆盖（`overlay`）<br>- 补齐 CLREQ 避头尾禁则、中西文自动视觉间距（盘古之白）、连续标点微调、Canvas 圆角双倍描边优化 | 单侧障碍物区间减法单测（含极窄槽位过滤）、行首/行尾禁则标点单测、IR 快照测试 | Web 验证页切换包围/跳过/覆盖 3 种图文模式，导入含密集标点与中英混排测试文本检查视觉效果 |
| **`v0.0.4`** | Pre-release | **中文稿纸模式（原稿用纸）**<br>- 实现 `GridLayouter`：方格线渲染、汉字与标点占格、行首禁则标点行尾挂出<br>- 实现英文单词跨格连续排布（隐藏内部竖格线、行尾不足整词换行）<br>- 实现稿纸整数网格块配图扣除与跨页 | 稿纸英文跨格计算单测、超长英文词边界单测、标点挂出位置单测、网格分页快照测试 | Web 验证页切换内置稿纸模板，输入含英文专有名词与标点的中文段落核验方格对齐与挂出效果 |
| **`v0.0.5`** | Pre-release | **繁体/中文诗歌横竖排与竖排英文**<br>- 实现 `VerticalLayouter`：右向左列流（`vertical-rl`）、内置 ~35 个竖排标点映射表（含缺字 90° 旋转 fallback 与地区习惯偏移）<br>- 实现竖排英文 2 种主模式（标准 90° 侧排 / 短数字与缩写纵中横 + 长词侧排）及全正立装饰选项<br>- 支持诗歌按节不拆页、跳过整列/留白配图 | 竖排标点映射与坐标偏移单测、英文侧排/纵中横布局单测、诗节分页单测 | Web 验证页切换繁体竖排古诗与中西混排竖排模板，核验书名号/引号/句号位置及英文旋转朝向 |
| **`v0.0.6`** | Pre-release | **单行曲线标题与完整用户端交互**<br>- 接入 `svg-path-properties` 实现第 1 页单行缓曲线标题（含超长自动缩字号与直线降级）<br>- 完善纯静态 Web 应用完整交互：模板画廊、画布比例切换、普通/高精导出、`fflate` 多图 ZIP 打包、Web Share API 分享<br>- 实现用户手动导入本地 `.ttf/.otf/.woff2` 字体文件与基础字号/行距微调 | SVG Path 弧长切线采样与自动缩字号单测、本地 `FontFace` 加载封装单测、完整 E2E 冒烟测试 | 桌面与手机浏览器完整走通“选模板 → 输入文案 → 调字号/导本地字体 → 批量导出/分享”全流程 |
| **`v0.0.7`** | Pre-release | **精选模板与字体池完备、WebView 桥接与移动端压测**<br>- 扩充首批覆盖 5 组比例与全部排版模式的高颜值精选模板集<br>- 扩充精选分片 WebFont 池并补全 `THIRD_PARTY_LICENSES.md`<br>- 抽象 `ExportAdapter` 接口便于 iOS/Android WebView 原生桥接<br>- 优化离屏单 Canvas 串行多图导出内存占用，并部署 GitHub Pages 静态 Demo | 全模板 Schema 合法性与渲染回归测试、第三方许可证清单完整性检查 | 在 iOS Safari、Android Chrome、微信内置浏览器实机压测连续导出 10+ 张高精（3×）图片无崩溃、无丢字 |
| **`v1.0.0-rc.1`** | Pre-release | **正式版候选与文档冻结**<br>- 冻结 `TemplateSchema v1` 与核心引擎公开 API<br>- 补全中英文 `README.md`、模板开发扩展指南、`CONTRIBUTING.md`、完整 `CHANGELOG.md` | 全量 CI 回归 + 跨平台真机验收清单逐项签收 | 社区/作者全量体验验收，确认无阻断级 Bug |
| **`v1.0.0`** | **Formal Release** | **小纸头 v1.0.0 正式开源发布**<br>- 全部规划功能稳定交付，静态构建产物与在线 Demo 正式上线，面向开发者开放模板扩展与 App WebView 集成 | `main` 分支 CI 全绿 + 正式 Release Tag | 正式版静态站点与发布包开箱即用 |

---

## 5. 当前进度提示

- **当前所在分支**：`dev-v0.0.5`
- **已发布**：
  - [x] `v0.0.1` Pre-release（基线文档、工程骨架、CanvasPreset / TemplateSchema / RenderIR、CI & Release 工作流）
  - [x] `v0.0.2` Pre-release（端到端横排 MVP 闭环、4 套 OFL WebFont、Canvas 2D 高清多图导出、视觉与几何分层 Schema 重构）
  - [x] `v0.0.3` Pre-release（单侧障碍物绕排、跳过整行/文字覆盖、CLREQ 标点挤压与禁则、正交 `PageNumberSpec` 与自然中文页码、原创 SVG 素材）
  - [x] `v0.0.4` Pre-release（中文原稿用纸 `GridLayouter`、英文连续跨格隐藏竖线、标点行尾挂出、尾页印章整数网格扣图与盖印覆盖）
- **已完成（`v0.0.5`，待 PR Review 与手工验收）**：
  - [x] `VerticalLayouter` 右向左列流引擎（`vertical-rl`、与 `ruled-vertical` 乌丝栏对齐、续页顶部高度回收、诗节纵向居中 `poetryAlign: 'center'`）
  - [x] 内置 40 项竖排标点映射表（`U+FE10-FE49` 竖排专用字形 + 缺字顺时针 90° 旋转降级 + `traditional-center` 繁中居中 / `mainland` 大陆右上双风格 + WebFont 竖排标点分片预加载）
  - [x] 竖排英文 3 种模式（`tate-chu-yoko` 1~4 位短数字/缩写纵中横自动 `scaleX` 压缩 + 长词 90° 侧排 / 全 90° `sideways` / 全正立 `upright`）
  - [x] 诗歌按节不拆页分页与前景图跳过整列（`skip`）/ 覆盖（`overlay`）
  - [x] CI 与 Release 流水线接入 `actions/cache@v4` 缓存 `~/.cache/ms-playwright`
  - [x] 竖排全量单测、竖排 `PageRenderIR` 快照、Web 验证台「月白诗笺」交互开关与 Playwright E2E 校验
- **下一步**：完成 `v0.0.5` 人工 Review 与手工验证并确认 CI 全绿后，创建 PR 合并至 `main` 并发布 `v0.0.5` Pre-release；随后进入 `v0.0.6`（单行曲线标题与完整用户端交互）。
