# Third-Party Licenses & Asset Credits

All first-party source code in **xiaozhitou (小纸头)** is licensed under the **Apache License 2.0** (see [`LICENSE`](./LICENSE)).

This file tracks all third-party fonts, preset template images, and notable open-source assets bundled with or redistributed by this repository. Every bundled font and image **must** carry a permissive, free-for-commercial-use license that permits subsetting/redistribution (e.g., SIL OFL 1.1, Apache 2.0, MIT, CC0).

---

## 1. Built-in WebFonts

All built-in WebFonts are distributed as pre-sliced `unicode-range` `.woff2` subsets via Fontsource and are loaded on-demand by the browser.

| Font ID | Display Name | Script | License | Source / Upstream |
|---|---|---|---|---|
| `noto-serif-sc` | Noto Serif SC（思源宋体） | CJK | SIL OFL 1.1 | [`@fontsource/noto-serif-sc`](https://github.com/fontsource/font-files) / Google Fonts Noto CJK |
| `lxgw-wenkai` | LXGW WenKai（霞鹜文楷） | CJK | SIL OFL 1.1 | [`@fontsource/lxgw-wenkai`](https://github.com/fontsource/font-files) / [lxgw/LxgwWenKai](https://github.com/lxgw/LxgwWenKai) |
| `lora` | Lora | Latin | SIL OFL 1.1 | [`@fontsource/lora`](https://github.com/fontsource/font-files) / Cyreal |
| `inter` | Inter | Latin | SIL OFL 1.1 | [`@fontsource/inter`](https://github.com/fontsource/font-files) / Rasmus Andersson |

---

## 2. Preset Template Images & Visual Assets

> _No raster or external template images are bundled yet in `v0.0.1`. All future template assets will be registered below._

| Asset Path | Description | License | Author / Source |
|---|---|---|---|
| _(TBD in v0.0.3+)_ | — | — | — |

---

## 3. Code Dependencies Policy

All npm dependencies declared in `package.json` across the workspace are automatically audited in CI via `pnpm check:licenses`. Only Apache-2.0-compatible permissive licenses (such as `MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `CC0-1.0`, `0BSD`, `Python-2.0`, `BlueOak-1.0.0`, `MPL-2.0`) are permitted. Copyleft licenses (`GPL`, `AGPL`, `LGPL`, `SSPL`) are explicitly disallowed.
