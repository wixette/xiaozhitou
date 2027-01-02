# 小纸头 (`xiaozhitou`)

Lightweight CJK & Latin typography card engine — vertical poetry, manuscript grids, wrapped editorial layouts, and curved titles on pure static Web/Canvas.

**小纸头（xiaozhitou）** 是一个轻量级、可扩展的中西文图文卡片自动排版开源项目（Apache-2.0）。输入纯文本即可按预定义模板自动排版并导出 1 张或多张适配小红书、Instagram、微信朋友圈的高清图文卡片；构建产物为纯静态 HTML + CSS + JS，零后端依赖，既可直接部署网站，也可通过 WebView 嵌入 iOS / Android App。

---

## 核心特性规划

- **中文与中西文混排优先**：针对中文标点避头尾、盘古间距与中西文双字体混排优化。
- **三大正交排版模式**：
  - **横排图文模式**：支持贴边单侧绕排、跳过整行与覆盖图片。
  - **中文稿纸模式**：标点占格 + 行尾挂出，英文单词跨格连续排布不打散。
  - **繁中竖排诗歌模式**：右向左列流（`vertical-rl`）、竖排标点映射与英文侧排/纵中横。
- **单行曲线标题**：支持标准 SVG Path 缓曲线标题与超长自动缩字号。
- **固定画布比例与两档导出**：内置 `3:4` / `4:5` / `1:1` / `9:16` / `4:3` 预设，支持普通（`2×`）与高精（`3×`）分辨率导出。
- **纯前端字体方案**：站内精选开源分片 WebFont 池 + 支持用户手动导入本地 `.ttf/.otf/.woff2` 字体文件。

---

## 项目文档

- [需求规格说明（取舍确认版）](./docs/requirements.md)
- [技术调研、架构决策（ADR）与技术栈选型](./docs/tech-stack-and-architecture.md)
- [开发方式、开源合规与里程碑路线图](./docs/development-and-roadmap.md)
- [第三方字体与素材许可台账](./THIRD_PARTY_LICENSES.md)
- [变更日志](./CHANGELOG.md)

---

## 仓库结构

```text
xiaozhitou/
├── packages/
│   └── core/          # @xiaozhitou/core — 纯 TS 排版/Schema/IR 核心（零 UI 依赖）
├── apps/
│   └── web/           # @xiaozhitou/web — 纯静态 Web 应用与手工验收台
├── docs/              # 需求规格、ADR 架构记录与里程碑计划
├── scripts/           # 许可证合规审计等工程脚本
└── .github/workflows/ # CI 与自动发布静态产物工作流
```

---

## 快速开始（v0.0.2 MVP）

前置条件：Node.js `>= 20`、pnpm `>= 9`。

```bash
# 安装依赖
pnpm install

# 类型检查
pnpm typecheck

# 代码规范与格式检查
pnpm lint

# 运行单元测试与覆盖率检查
pnpm test:coverage

# 命令行 Schema 与画布预设校验
pnpm verify:schema

# 构建 core 与纯静态 Web 产物（输出至 apps/web/dist）
pnpm build

# 浏览器端到端渲染与 PNG 导出冒烟测试（Playwright）
pnpm test:e2e

# 依赖与开源合规检查
pnpm check:licenses

# 启动本地卡片排版预览与导出调试台
pnpm dev
```

---

## License

Licensed under the [Apache License, Version 2.0](./LICENSE). See [NOTICE](./NOTICE) and [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md) for attribution and third-party asset policies.
