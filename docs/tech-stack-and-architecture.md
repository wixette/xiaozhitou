# 小纸头（xiaozhitou）技术调研、架构决策与技术栈选型记录

> **文档目的**：记录项目启动前对 JS/TS 中英文排版引擎、渲染与导出方案、字体加载方案的技术调研结果、核心架构决策（ADR）以及推荐技术栈选型，作为后续工程实现的基准参考。

---

## 1. 决定技术选型的核心约束

在评估各类开源方案前，首先提炼出决定架构上限与可行性的 4 个硬性约束：

1. **全端稳定出图（含 iOS Safari / 微信 WebView）**：最终交付物是高分辨率多图卡片（PNG/JPEG/WebP），且必须纯前端在手机和桌面浏览器稳定生成。
2. **中文字体体积与自定义字体支持**：既要支持模板内置的中文字体按需秒开（避免一次性下载 10~20MB 整包字体），又要支持用户导入任意 `.ttf/.otf/.woff2` 字体文件并精准测量渲染尺寸。
3. **非标准 Web 排版需求**：稿纸英文跨格不断词、繁体竖排标点与英文多朝向、贴边绕图、单行曲线标题、确定性分页——这些特性超出普通富文本或基础 Canvas 框架的能力边界。
4. **轻量纯静态 & 易嵌入 App**：最终产物为纯静态文件，包体应尽量轻量，且核心排版引擎须与前端 UI 解耦，方便未来通过 WebView 嵌入 iOS / Android App 或供开发者独立引用。

---

## 2. 主流 JS/TS 排版与渲染方案调研对比

### 2.1 方案横向评估

| 方案类别 | 代表开源库 | 本项目适配度 | 核心优势 | 针对本项目的核心短板 |
|---|---|---|---|---|
| **轻量 Canvas 测量/断行引擎** | **`@chenglou/pretext`** | ⭐⭐⭐⭐⭐<br>（推荐做底层底座） | ~15KB 零依赖；基于 `Intl.Segmenter` + 离屏 Canvas `measureText` 缓存，纯算术零 DOM 回流；原生支持逐行变宽绕图（`layoutNextLine`）与多字体混排（`rich-inline`）；天然兼容 WebFont 与 `FontFace` 导入字体 | 仅负责测量与水平断行，不含渲染层；无原生竖排、稿纸、曲线标题；CLREQ 级标点挤压/竖排标点需上层薄封装 |
| **WASM 重型图形/排版引擎** | `CanvasKit` (Skia WASM)、`harfbuzzjs`、`Typst.ts`、`Parley` | ⭐⭐ | 字形级精度极高；HarfBuzz 原生支持 OpenType `vert` 竖排字形替换 | 包体过大（CanvasKit ~7MB+、Typst ~10MB+），严重拖累纯静态站移动端首屏；Typst 竖排仍非原生完善；HarfBuzz 仅做塑形，不含断行/绕图/稿纸/分页 |
| **DOM/CSS 排版 + 截图导出** | 原生 CSS (`vertical-rl`, `shape-outside`, `text-autospace`) + `modern-screenshot` / `snapdom` / `html2canvas` | ⭐⭐ | 浏览器原生支持 `vertical-rl` 与 OpenType `vert` 竖排标点 | **移动端导出极脆弱**：iOS Safari 与微信内置浏览器下 `SVG <foreignObject>` 截图常丢字体、大字体转 Base64 易触发内存崩溃；CSS 难以优雅实现“稿纸不拆英文单词”及确定性段落分页 |
| **传统 Web 竖排/分页库** | `nehan.js`、`Denkiame/Tategaki` | ⭐⭐ | 专注日/中文竖排与禁则处理 | 强耦合 DOM/HTML 渲染（仍面临导出图片难题）；不支持稿纸英文连续排版、曲线标题与绕图；生态偏日文或较老旧 |
| **Canvas 场景图框架** | `Konva.js`、`Fabric.js`、`PixiJS` | ⭐⭐⭐<br>（仅适合作为可选图形层） | 图层管理成熟、自带 `Konva.TextPath` 曲线文字与高清导出 | **文字排版能力薄弱**：缺乏中文避头尾、竖排、绕图、稿纸、自动分页；对于模板驱动型产品（非自由画板）引入过重 |

### 2.2 对 `@chenglou/pretext` 的深度评估结论

`@chenglou/pretext` 是目前 JS/TS 生态中最适合本项目底层定位的轻量开源库：
- **适合直接复用**：
  - `prepareWithSegments` / `layoutNextLine`：允许按行动态传入不同可用宽度，极其契合“单侧绕图”与“分页逐行消费”。
  - `@chenglou/pretext/rich-inline`：原生支持将文本拆分为多个不同 `font` 的 inline run 并统一测宽与断行，直接契合“中西文不同字体混排”。
  - 以浏览器 Canvas 2D `measureText` 为测量真相源，保证了测量结果与 Canvas 2D 最终绘制像素一致。
- **不适合强行魔改，应由上层独立模块实现**：
  - **稿纸模式**（整数网格分配 + 英文跨格 + 行尾挂出标点）
  - **竖排模式**（右向左列流 + 竖排标点映射 + 英文侧排/纵中横）
  - **单行曲线标题**（SVG Path 弧长与切线几何采样）
  - **CLREQ 中文排版微调与分页状态机**

### 2.3 调研核心结论

> 目前 JS/TS 生态中**不存在**开箱即用即可同时满足本项目全部需求的单体排版库。  
> **最优解**：以 **`@chenglou/pretext`** 作为横排/混排/绕图的底层测量断行引擎，上层自研轻量、模块化的 **CLREQ 中文排版与分页内核（输出统一 Render IR）**，最终由**原生 HTML5 Canvas 2D** 统一承担实时预览与高分辨率多图导出。

---

## 3. 核心架构决策记录（ADR）

以下 8 项决策已在需求评审阶段明确锁定，作为项目 v0.x 开发的架构红线：

### ADR-001：统一采用 HTML5 Canvas 2D 渲染与导出，放弃 DOM 截图方案
- **决策**：预览画布与最终导出的高清图片共用同一套 Canvas 2D 渲染管线（消费排版引擎输出的 Render IR）。
- **理由**：彻底规避 iOS Safari / 微信 WebView 下 `SVG <foreignObject>` 丢字体、内存溢出和 CSS 渲染差异，实现 100% 所见即所得，同时满足纯静态站与 App WebView 嵌入的稳定性要求。

### ADR-002：采用“精选分片 WebFont 池 + 本地字体文件导入”，放弃枚举系统本地字体
- **决策**：不再尝试读取或枚举用户电脑/手机系统已安装字体；模板字体全部来自站内预切分的开源/免费商用 WebFont 池（附带离线标定元数据），同时支持用户手动选择本地 `.ttf/.otf/.woff2` 文件通过 `FontFace` API 前端加载。
- **理由**：Safari、Firefox 及全部主流手机浏览器均不支持 `window.queryLocalFonts()`；同时系统字体基线、标点位置与竖排字形覆盖率不可控，强行支持会严重拉低排版美观度与稳定性。

### ADR-003：三大正文排版引擎正交解耦，不做笛卡尔积交叉组合；视觉底纹与稿纸排版分离
- **决策**：模板层面仅允许激活 1 种正文主引擎（`horizontal` 横排绕图 / `grid` 稿纸 / `vertical` 竖排），禁止将不规则绕图与竖排、稿纸叠加。同时，笔记本视觉底纹（`PaperPatternSpec`：横线/竖线/无缝方格/点阵）作为独立装饰层仅与 `horizontal` / `vertical` 组合使用，禁止与自带动态格线的 `grid` 稿纸模式重叠。
- **理由**：将复杂度与测试矩阵从 $O(N^3)$ 降至线性 $O(N)$，预估核心引擎代码量可控制在 1200~1800 行纯 TS 内；将静态底纹与动态稿纸格线（需按英文跨格动态隐藏内部竖线）解耦后，既能轻松做出“手写体横线本 / 乌丝栏竖排诗 / 无缝方格与点阵手账”，又不污染稿纸排版器逻辑。

### ADR-004：图文包围限定为“贴边单侧绕排”，统一由 `margin` 控制图文间距
- **决策**：启用 `wrap`（包围）的前景图须贴版心左侧或右侧放置，轮廓抽象为矩形/圆形/简单凸多边形，确保每行最多产生 1 个连续可用文本槽位；居中大图只用 `skip`（跳过行/列）或 `overlay`（文字覆盖）。图片适配方式（`fit: 'contain' | 'cover' | 'fill'`、`objectPosition`、`borderRadius`）与图文安全间距（`margin`）统一提升为前景图一级字段。
- **理由**：单槽位区间减法可直接喂给 `pretext` 的 `layoutNextLine`，避免双栏阅读顺序歧义，也防止手机窄屏卡片出现仅剩数个字的碎栏；统一 `margin` 作为单一真相源，同时覆盖 `wrap`、`skip` 以及底纹避让前景图的裁切区计算。

### ADR-005：稿纸采用标点行尾挂出 + 英文跨格；竖排英文收敛 2 种主模式
- **决策**：
  - 稿纸模式遇到行首禁则标点采用行尾挂出（不回溯重排整行）；英文词向上取整跨格连续绘制并隐藏内部竖格线，不做词内连字符断词。
  - 竖排混排英文收敛为“顺时针 90° 侧排”与“短数字/缩写纵中横 + 长词侧排”（辅以全正立装饰选项），不引入庞大的英文音节断词词典。
- **理由**：保持全部布局算法为纯前向单遍扫描，无回溯死循环风险，同时兼顾真实中文手写稿纸与现代竖排出版的视觉审美。

### ADR-006：曲线标题限定单行缓曲线 + 自动缩字号；分页采用前向确定性状态机
- **决策**：
  - 曲线标题强制单行，使用标准 SVG Path，超长自动缩字号（不折多行曲线）。
  - 分页支持 3 种枚举策略（满页逐行填满 / 段落边界 / 诗歌按节），内置模板统一设定 `minOrphanLines: 1, minWidowLines: 1`（**默认不做孤行/寡行保护**，更符合手写随笔与社交卡片的用户直觉；底层引擎仍保留可配置参数供第三方扩展模板按需启用），不做为填满尾页而反推重排前页的全局回溯优化。
- **理由**：消除高曲率撞字与跨页全局回溯带来的状态爆炸，改用 UI 字号/行距微调和模板尾页装饰实现更好的交互体验。

### ADR-007：采用 TypeScript + Vite 构建纯静态产物，核心引擎与 UI 彻底解耦
- **决策**：放弃“零 build 手写原生源码”，采用 TypeScript 强类型开发并通过 Vite 构建为纯静态 HTML + CSS + JS；代码结构上严格分离“纯 TS 排版渲染核心”与“Web UI 壳层”。
- **理由**：复杂坐标与状态机高度依赖静态类型保障；同时便于衔接 `cn-font-split` 字体切片、Tree-shaking，以及未来开发者独立引入核心包或嵌入 App WebView。

### ADR-008：固定 5 组预设画布比例、逻辑/物理倍率解耦，以及“视觉顶层唯一 + 几何按比例独立”分层
- **决策**：
  1. 收敛画布为 `3:4`、`4:5`、`1:1`、`9:16`、`4:3` 共 5 组固定比例，所有逻辑基准宽高均为整数（`540` 短边基准）；每套模板显式声明支持的画布比例子集（或全集）。排版全程在 `1×` 逻辑坐标内计算并生成 `PageRenderIR`，导出时通过 `ctx.scale(2, 2)`（普通）或 `ctx.scale(3, 3)`（高精）直接渲染。
  2. **模板 Schema 严格分离「视觉样式（顶层唯一）」与「几何布局（按比例独立）」**：`fonts`、`background`、`titleStyle`、`paperPattern`、`bodyStyle`、`bodyLayout`、`pagination`、`pageNumber` 全部在模板顶层定义，保证跨比例切换时视觉风格 100% 一致；`layouts[ratio]` 仅承载随画布宽高变化的几何参数（`padding`、`bodyBounds`、`footerHeight`、`foregroundImages`、`title.bounds`/`curve`/局部字号覆盖、可选 `paperPatternRegion` 自定义矩形、可选 `gridDimensions` 稿纸行列覆盖）。
- **理由**：
  1. **排版与分辨率彻底解耦**：切换普通/高精无需重新测量字体或重算分页，两档结果 100% 像素对齐、零漂移。
  2. **根治跨比例视觉漂移**：同一套模板切换画布比例时，不会因复制粘贴导致底纹线型/颜色或标题样式意外跳变，同时保留各比例独立定义矩形与曲线的完全自由度。
  3. **移动端内存绝对安全**：高精档最大画布为 `9:16` 的 `1620 × 2880`（约 467 万像素，单张未压缩 RGBA 位图约 18MB），远低于 iOS Safari 单画布像素上限，彻底避免导出白屏崩溃。

---

## 4. 引擎总体架构与管线设计

排版核心设计为无 UI 依赖的四阶段纯 TypeScript 管线：

```text
[用户输入文本] + [Template Schema] + [字体元数据]
        │
        ▼  Stage 1: Tokenizer & Script Segmentation
        │  原生 Intl.Segmenter + Unicode 区块切分
        │  输出原子 Token：[CJK字 | 行首禁则标点 | 行尾禁则标点 | 英文词/数字 | 换行]
        │
        ▼  Stage 2: Font Loader & Metrics Cache
        │  document.fonts.load(font, uniqueChars) 等待分片就绪
        │  离屏 Canvas measureText 缓存宽高与 actualBoundingBoxAscent/Descent
        │
        ▼  Stage 3: Orthogonal Layouters & Paginator
        │  ├── HorizontalLayouter （@chenglou/pretext + 单侧障碍物区间减法 + CLREQ 微调）
        │  ├── GridLayouter       （稿纸网格分配 + 英文跨格 + 标点挂出）
        │  ├── VerticalLayouter   （右向左列排 + 竖排标点映射表 + 英文侧排/纵中横）
        │  ├── CurveTitleLayouter （svg-path-properties 弧长/切线采样 + 超长缩字号）
        │  └── Paginator          （首页/续页/尾页容器消费 + 3 种确定性分页策略）
        │
        ▼  Stage 4: Render IR -> HTML5 Canvas 2D Renderer
        │  消费统一渲染指令流 PageRenderIR[]（背景、矢量底纹[even-odd 裁切让开前景图]、前景图、稿纸格线、逐字/词绘制、页码）
        │  同一渲染器输出实时预览 Canvas 与高清导出 Blob（PNG / JPEG / WebP）
```

---

## 5. 推荐整体技术栈清单

| 技术层次 | 推荐选型 | 选型依据 |
|---|---|---|
| **语言与构建** | **TypeScript + Vite** | 强类型护航复杂排版状态机；构建产物为纯静态 HTML+CSS+JS，零后端即可部署或打进 App 本地资源包。 |
| **工程组织** | **Monorepo 或清晰分层（`packages/core` + `apps/web`）** | 排版内核零框架依赖，既支撑官方静态 Web 应用，也便于第三方开发者直接集成或扩展模板。 |
| **文本测量与横排/绕图底座** | **`@chenglou/pretext`**（含 `/rich-inline`）+ 原生 **`Intl.Segmenter`** | ~15KB 零依赖，纯算术零 DOM 回流，原生支持多字体混排与逐行变宽绕图；原生 `Intl.Segmenter` 精准切分字素与西文词，零额外体积。 |
| **曲线几何库** | **`svg-path-properties`** | ~5KB，直接解析设计师导出的标准 SVG Path 字符串，精确计算总弧长、采样点坐标与切线角度。 |
| **中文高级排版与分页内核** | **自研纯 TS 模块** | 实现 CLREQ 避头尾/盘古间距/标点挤压、稿纸网格分配器、竖排标点映射与英文多朝向布局、单侧障碍物区间减法、分页状态机。 |
| **渲染与高清导出** | **原生 HTML5 Canvas 2D** | 桌面端与移动端（iOS/Android/微信）一致性最高，无 `foreignObject` 坑，无需引入重型画布框架。 |
| **中文字体切片工程** | **`cn-font-split`**（构建/预处理期） | 将模板内置的 5~20MB 中文字体切分为 ~50-70KB 的 `.woff2` 分片 + `unicode-range` CSS，实现按字按需加载。 |
| **字体加载 API** | 原生 **`CSS Font Loading API`** + **`FontFace` API** | 控制分片按需下载就绪时机，以及纯前端加载用户本地导入的字体文件。 |
| **多图导出与移动端分享** | **`fflate`** + **Web Share API**（+ App WebView JSBridge 钩子） | `fflate`（~8KB）替代臃肿的 JSZip 做桌面端多图 ZIP 打包；移动端优先调用 `navigator.share({ files })` 存相册，不支持时降级为长按保存或调用原生桥接。 |
| **前端 UI 层（可选壳层）** | **React 19 + Zustand** 或 **Vue 3 + Pinia** + **Tailwind CSS** | 仅负责输入、模板/字体选择与多图预览交互，保持极薄且可随时替换。 |

---

## 6. 关键工程避坑指南（实战备忘）

1. **`unicode-range` 分片字体在 Canvas 2D 下不会自动触发下载**
   - 直接调用 `ctx.measureText` / `ctx.fillText` 不会驱动浏览器拉取对应字符的 `.woff2` 分片。
   - **必做措施**：每次文本或字体变化后，先对用户输入去重得到 `uniqueChars`，显式 `await document.fonts.load(...)` 等待所有对应分片加载完成，再触发 `pretext` 测量与 Canvas 渲染。

2. **HTML5 Canvas 2D 不支持 OpenType `vert` 竖排标点替换**
   - 直接逐字向下绘制会导致 `「」《》（）——……` 依然横向显示，逗号句号位置错乱。
   - **必做措施**：内置约 35 个常用标点的竖排映射表（优先映射至 Unicode 竖排兼容形式如 `﹁﹂︽︾︵︶︱︙`）；若用户导入的自定义字体缺失某竖排字形，运行时检测后自动 fallback 为原字符顺时针旋转 90° 绘制；逗号/句号/顿号依据模板地区风格施加精细 `(dx, dy)` 偏移。

3. **Canvas 2D 中文描边容易产生尖刺并“吃掉”细笔画**
   - **必做措施**：描边时统一设置 `ctx.lineJoin = 'round'`、`ctx.miterLimit = 2`，采用 **“先以 2 倍目标线宽执行 `strokeText`，再执行 `fillText` 覆盖内半边描边”** 的经典画法，确保细宋体/楷体笔画清晰无毛刺。

4. **移动端高分辨率多图导出内存控制**
   - iOS Safari 对同时存在的超大 `<canvas>` 总像素面积有严格上限（容易触发白屏或页面重载）。
   - **必做措施**：基于 ADR-008 锁定的分辨率上限（最高高精档 `1620 × 2880` ≈ 4.67M px，单张位图内存 ≤ 18MB），预览阶段使用适度缩放画布；批量导出多张高清卡片时，**复用单个离屏 Canvas 串行渲染 → `toBlob` → 立即释放临时 URL**，避免同时创建 N 个高清 Canvas。
   - **素材清晰度提示**：模板预置背景图/前景图按高精档（`3×`）分辨率或 SVG 制作，普通档（`2×`）自动高质量降采样，兼顾锐度与体积。

5. **iOS / Android WebView 嵌入适配**
   - 部分 App 内置 WebView 拦截 `<a download>` 或不支持 Web Share API。
   - **必做措施**：将导出动作抽象为可注入的 `ExportAdapter` 接口，Web 默认走浏览器下载/分享，嵌入 App 时外部只需注入 JSBridge 回调接收 PNG Blob / Base64 即可直接存入系统相册。

6. **横排 `skip`（跳过所在行）前景图的纵向对称与网格相位**
   - 横排分页器统一按 `lineHeight` 网格步进（确保带横线底纹的笔记本在跳过前景图后，下方文字基线仍严格贴齐横线零漂移）。
   - **模板设计最佳实践**：为 `skip` 图片预留整数行窗口 `bandHeight = N × lineHeight`（`N = ceil((imgHeight + 2 × desiredMarginY) / lineHeight)`），将图片居中置于该窗口 `y = bodyBounds.y + startRow × lineHeight + (bandHeight - imgHeight) / 2`，并确保 `margin.top/bottom < (bandHeight - imgHeight) / 2`（不溢出到相邻正文行），即可保证图片上下到文字字形的视觉距离完全相等，且底纹避让不会多切一条孤立空行。若模板同时将 `paragraphGap` 设为 `0` 或 `lineHeight` 的整数倍，该对称性在任意用户分段输入下都绝对成立。

---

## 7. 建议分阶段开发路线图

- **Phase 1（MVP 闭环）**：敲定 `Template Schema` 与 `PageRenderIR` 类型定义；打通 `cn-font-split` + `document.fonts.load` 字体链路；实现横排引擎（`pretext`）+ 确定性分页 + Canvas 2D 高清多图导出。
- **Phase 2（核心特色引擎）**：依次补齐 `VerticalLayouter`（竖排标点表 + 英文 2 种主朝向）→ 单侧障碍物绕图 → `GridLayouter`（稿纸英文跨格 + 标点挂出）→ `CurveTitleLayouter`（单行曲线标题）。
- **Phase 3（打磨与开源发布）**：补充 CLREQ 标点挤压/盘古间距微调、用户导入本地字体文件体验、首批高颜值精选模板集合、iOS Safari / 微信 WebView 真机压测，以及完善的模板扩展开发文档。
