# Third-Party Licenses & Asset Credits

All first-party source code in **xiaozhitou (小纸头)** is licensed under the **Apache License 2.0** (see [`LICENSE`](./LICENSE)).

This file tracks all third-party fonts, preset template images, and notable open-source assets bundled with or redistributed by this repository. Every bundled font and image **must** carry a permissive, free-for-commercial-use license that permits subsetting/redistribution (e.g., SIL OFL 1.1, Apache 2.0, MIT, CC0).

---

## 1. Built-in WebFonts

> _No built-in WebFont subsets are bundled yet in `v0.0.1`. Curated open-source CJK and Latin fonts will be registered below starting from `v0.0.2`._

| Font ID | Display Name | Script | License | Source / Upstream |
|---|---|---|---|---|
| _(TBD in v0.0.2)_ | — | — | — | — |

---

## 2. Preset Template Images & Visual Assets

> _No raster or external template images are bundled yet in `v0.0.1`. All future template assets will be registered below._

| Asset Path | Description | License | Author / Source |
|---|---|---|---|
| _(TBD in v0.0.3+)_ | — | — | — |

---

## 3. Code Dependencies Policy

All npm dependencies declared in `package.json` across the workspace are automatically audited in CI via `pnpm check:licenses`. Only Apache-2.0-compatible permissive licenses (such as `MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `CC0-1.0`, `0BSD`, `Python-2.0`, `BlueOak-1.0.0`, `MPL-2.0`) are permitted. Copyleft licenses (`GPL`, `AGPL`, `LGPL`, `SSPL`) are explicitly disallowed.
