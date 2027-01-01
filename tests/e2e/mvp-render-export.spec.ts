// SPDX-License-Identifier: Apache-2.0

import { expect, test } from '@playwright/test';

test.describe('v0.0.2 MVP Smoke E2E: Pretext Layout, WebFont & Canvas PNG Export', () => {
  test('renders multi-page CJK/Latin cards onto non-blank canvases and exports exact 2x/3x PNG dimensions', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');

    // Wait for initial Pretext + Canvas 2D multi-page render
    await expect(page.locator('#engine-meta')).toContainText('@chenglou/pretext + Canvas 2D');
    const canvases = page.locator('#cards-grid canvas');
    await expect(canvases.first()).toBeVisible();
    const initialCount = await canvases.count();
    expect(initialCount).toBeGreaterThanOrEqual(2);

    // Verify rendered canvas is non-blank (contains distinct background, lines & dark text pixels)
    const pixelStats = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#cards-grid canvas');
      if (!canvas) return null;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let darkPixels = 0;
      let lightPixels = 0;
      for (let i = 0; i < data.length; i += 16) {
        const r = data[i] ?? 255;
        const g = data[i + 1] ?? 255;
        const b = data[i + 2] ?? 255;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum < 120) darkPixels += 1;
        else if (lum > 220) lightPixels += 1;
      }
      return { width: canvas.width, height: canvas.height, darkPixels, lightPixels };
    });

    expect(pixelStats).not.toBeNull();
    expect(pixelStats?.width).toBe(1080);
    expect(pixelStats?.height).toBe(1440);
    expect(pixelStats?.darkPixels).toBeGreaterThan(200);
    expect(pixelStats?.lightPixels).toBeGreaterThan(1000);

    // Export 2x (standard) & 3x (hd) PNGs for 3:4 and verify real PNG IHDR binary headers!
    const export34 = await page.evaluate(async () => {
      const readPngHeader = async (blob: Blob) => {
        const buf = new Uint8Array(await blob.arrayBuffer());
        const view = new DataView(buf.buffer);
        // PNG magic: 0x89 0x50 0x4E 0x47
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

    expect(export34.stdCount).toBe(initialCount);
    expect(export34.hdCount).toBe(initialCount);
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

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
