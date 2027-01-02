// SPDX-License-Identifier: Apache-2.0

import { expect, test } from '@playwright/test';

test.describe('v0.0.3 Smoke E2E: Obstacle Wrapping, CLREQ, WebFont & Canvas PNG Export', () => {
  test('renders multi-page CJK/Latin cards with foreground images, toggles wrap/skip/overlay, and exports exact 2x/3x PNGs', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');

    // Wait for initial Pretext + Canvas 2D render with foreground botanical SVG
    await expect(page.locator('#engine-meta')).toContainText('@chenglou/pretext + Canvas 2D');
    await expect(page.locator('#image-mode-field')).toBeVisible();
    await expect(page.locator('#grid-options-group')).toBeHidden();
    await expect(page.locator('#vertical-options-group')).toBeHidden();
    const canvases = page.locator('#cards-grid canvas');
    await expect(canvases.first()).toBeVisible();
    const initialCount = await canvases.count();
    expect(initialCount).toBeGreaterThanOrEqual(2);

    // Verify rendered canvas contains both dark text and colored foreground illustration pixels
    const pixelStats = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#cards-grid canvas');
      if (!canvas) return null;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let darkPixels = 0;
      let coloredPixels = 0;
      for (let i = 0; i < data.length; i += 16) {
        const r = data[i] ?? 255;
        const g = data[i + 1] ?? 255;
        const b = data[i + 2] ?? 255;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum < 120) darkPixels += 1;
        if (Math.abs(g - r) > 15 || Math.abs(g - b) > 15) coloredPixels += 1;
      }
      return { width: canvas.width, height: canvas.height, darkPixels, coloredPixels };
    });

    expect(pixelStats).not.toBeNull();
    expect(pixelStats?.width).toBe(1080);
    expect(pixelStats?.height).toBe(1440);
    expect(pixelStats?.darkPixels).toBeGreaterThan(200);
    expect(pixelStats?.coloredPixels).toBeGreaterThan(200);

    // Exercise all v0.0.3 foreground image interaction modes (wrap-circle, skip, overlay)
    for (const mode of ['wrap-circle', 'skip', 'overlay', 'default']) {
      await page.locator('#image-mode-select').selectOption(mode);
      await expect(page.locator('#engine-meta')).toContainText(`图文：${mode}`);
      await expect(page.locator('#cards-grid canvas').first()).toBeVisible();
    }

    // Exercise dense punctuation sample toggle button (fill & restore default)
    await page.locator('#load-punct-btn').click();
    await expect(page.locator('#load-punct-btn')).toHaveText('恢复默认测试文案');
    await expect(page.locator('#title-input')).toHaveValue('《排版札记》：“标点与留白”');
    await expect(page.locator('#cards-grid canvas').first()).toBeVisible();

    await page.locator('#load-punct-btn').click();
    await expect(page.locator('#load-punct-btn')).toHaveText('填充密集标点测试文案');
    await expect(page.locator('#title-input')).toHaveValue('小纸头 · 图文绕排与中文微调');
    await expect(page.locator('#cards-grid canvas').first()).toBeVisible();

    // Export 2x (standard) & 3x (hd) PNGs for 3:4 and verify real PNG IHDR binary headers
    const export34 = await page.evaluate(async () => {
      const readPngHeader = async (blob: Blob) => {
        const buf = new Uint8Array(await blob.arrayBuffer());
        const view = new DataView(buf.buffer);
        const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
        return { isPng, width: view.getUint32(16), height: view.getUint32(20), size: blob.size };
      };
      const std = await window.__xiaozhitouExportBlobs?.('standard');
      const hd = await window.__xiaozhitouExportBlobs?.('hd');
      return {
        stdCount: std?.length ?? 0,
        hdCount: hd?.length ?? 0,
        stdFirst: std?.[0] ? await readPngHeader(std[0].blob) : null,
        hdFirst: hd?.[0] ? await readPngHeader(hd[0].blob) : null,
      };
    });

    expect(export34.stdCount).toBeGreaterThanOrEqual(1);
    expect(export34.hdCount).toBe(export34.stdCount);
    expect(export34.stdFirst?.isPng).toBe(true);
    expect(export34.stdFirst?.width).toBe(1080);
    expect(export34.stdFirst?.height).toBe(1440);
    expect(export34.hdFirst?.isPng).toBe(true);
    expect(export34.hdFirst?.width).toBe(1620);
    expect(export34.hdFirst?.height).toBe(2160);

    // Switch to 1:1 square ratio and verify export dimensions become 1080x1080 and 1620x1620
    await page.locator('#ratio-buttons button[data-ratio="1:1"]').click();
    await expect(page.locator('#gallery-summary')).toContainText('1080 × 1080');

    const export11 = await page.evaluate(async () => {
      const std = await window.__xiaozhitouExportBlobs?.('standard');
      const hd = await window.__xiaozhitouExportBlobs?.('hd');
      return {
        stdDims: std?.[0] ? { w: std[0].width, h: std[0].height } : null,
        hdDims: hd?.[0] ? { w: hd[0].width, h: hd[0].height } : null,
      };
    });

    expect(export11.stdDims).toEqual({ w: 1080, h: 1080 });
    expect(export11.hdDims).toEqual({ w: 1620, h: 1620 });

    // v0.0.4: Switch to Chinese Manuscript Grid template, load grid demo passage, verify green grid & red stamp
    await page.locator('#mvp-template-buttons button[data-tpl="sample-manuscript-grid"]').click();
    await expect(page.locator('#engine-meta')).toContainText('GridLayouter (原稿用纸)');
    await expect(page.locator('#image-mode-field')).toBeHidden();
    await expect(page.locator('#grid-options-group')).toBeVisible();
    await page.locator('#load-grid-btn').click();
    await expect(page.locator('#load-grid-btn')).toHaveText('恢复默认测试文案');

    const gridCanvases = page.locator('#cards-grid canvas');
    await expect(gridCanvases.first()).toBeVisible();
    const gridCount = await gridCanvases.count();
    expect(gridCount).toBeGreaterThanOrEqual(2);

    // Verify green grid lines on first page and red seal stamp pixels on final page
    const gridPixelCheck = await page.evaluate(() => {
      const canvases = Array.from(
        document.querySelectorAll<HTMLCanvasElement>('#cards-grid canvas'),
      );
      const first = canvases[0];
      const last = canvases[canvases.length - 1];
      if (!first || !last) return null;
      const ctx0 = first.getContext('2d');
      const ctxLast = last.getContext('2d');
      if (!ctx0 || !ctxLast) return null;

      const d0 = ctx0.getImageData(0, 0, first.width, first.height).data;
      let greenGridPixels = 0;
      for (let i = 0; i < d0.length; i += 16) {
        const r = d0[i] ?? 255;
        const g = d0[i + 1] ?? 255;
        const b = d0[i + 2] ?? 255;
        if (g > r + 15 && g > b + 5 && g < 210) greenGridPixels += 1;
      }

      const dLast = ctxLast.getImageData(0, 0, last.width, last.height).data;
      let redStampPixels = 0;
      for (let i = 0; i < dLast.length; i += 16) {
        const r = dLast[i] ?? 0;
        const g = dLast[i + 1] ?? 255;
        const b = dLast[i + 2] ?? 255;
        if (r > 140 && r > g + 60 && r > b + 60) redStampPixels += 1;
      }

      return { greenGridPixels, redStampPixels };
    });

    expect(gridPixelCheck).not.toBeNull();
    expect(gridPixelCheck?.greenGridPixels).toBeGreaterThan(200);
    expect(gridPixelCheck?.redStampPixels).toBeGreaterThan(50);

    // Verify 9:16 manuscript grid export dimensions (1080x1920 standard & 1620x2880 hd)
    await page.locator('#ratio-buttons button[data-ratio="9:16"]').click();
    await expect(page.locator('#gallery-summary')).toContainText('1080 × 1920');

    const export916 = await page.evaluate(async () => {
      const std = await window.__xiaozhitouExportBlobs?.('standard');
      const hd = await window.__xiaozhitouExportBlobs?.('hd');
      return {
        stdDims: std?.[0] ? { w: std[0].width, h: std[0].height } : null,
        hdDims: hd?.[0] ? { w: hd[0].width, h: hd[0].height } : null,
      };
    });

    expect(export916.stdDims).toEqual({ w: 1080, h: 1920 });
    expect(export916.hdDims).toEqual({ w: 1620, h: 2880 });

    // v0.0.5: Switch to Traditional Chinese Vertical Poetry template, load poem, verify options & exports
    await page.locator('#mvp-template-buttons button[data-tpl="sample-vertical-poetry"]').click();
    await expect(page.locator('#engine-meta')).toContainText('VerticalLayouter (vertical-rl)');
    await expect(page.locator('#vertical-options-group')).toBeVisible();
    await expect(page.locator('#image-mode-field')).toBeHidden();
    await expect(page.locator('#grid-options-group')).toBeHidden();

    await page.locator('#load-vertical-btn').click();
    await expect(page.locator('#load-vertical-btn')).toHaveText('恢复默认测试文案');
    await expect(page.locator('#cards-grid canvas').first()).toBeVisible();

    for (const ori of ['sideways', 'upright', 'tate-chu-yoko']) {
      await page.locator('#vertical-english-select').selectOption(ori);
      await expect(page.locator('#engine-meta')).toContainText(`英文：${ori}`);
    }
    await page.locator('#vertical-punct-select').selectOption('mainland');
    await expect(page.locator('#engine-meta')).toContainText('标点：mainland');
    await page.locator('#vertical-image-select').selectOption('skip-col');
    await expect(page.locator('#cards-grid canvas').first()).toBeVisible();

    // Verify rendered vertical canvas has dark ink text pixels
    const verticalDarkPixels = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#cards-grid canvas');
      if (!canvas) return 0;
      const ctx = canvas.getContext('2d');
      if (!ctx) return 0;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let dark = 0;
      for (let i = 0; i < data.length; i += 16) {
        const lum =
          0.299 * (data[i] ?? 255) + 0.587 * (data[i + 1] ?? 255) + 0.114 * (data[i + 2] ?? 255);
        if (lum < 120) dark += 1;
      }
      return dark;
    });
    expect(verticalDarkPixels).toBeGreaterThan(200);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
