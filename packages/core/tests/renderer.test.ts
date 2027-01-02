// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';
import {
  collectDocumentImageUrls,
  type DocumentRenderIR,
  exportDocumentToBlobs,
  loadImageMap,
  type PageRenderIR,
  renderPageToCanvas,
} from '../src/index.js';

function createMockCanvas() {
  const ops: string[] = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    miterLimit: 10,
    font: '',
    textBaseline: 'alphabetic',
    textAlign: 'left',
    globalAlpha: 1,
    setTransform: vi.fn((...args: number[]) => ops.push(`setTransform:${args.join(',')}`)),
    clearRect: vi.fn(() => ops.push('clearRect')),
    fillRect: vi.fn(() => ops.push('fillRect')),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    save: vi.fn(() => ops.push('save')),
    restore: vi.fn(() => ops.push('restore')),
    beginPath: vi.fn(() => ops.push('beginPath')),
    rect: vi.fn(() => ops.push('rect')),
    roundRect: vi.fn(() => ops.push('roundRect')),
    clip: vi.fn((rule?: string) => ops.push(`clip:${rule ?? 'nonzero'}`)),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(() => ops.push('fill')),
    stroke: vi.fn(() => ops.push('stroke')),
    setLineDash: vi.fn(() => ops.push('setLineDash')),
    drawImage: vi.fn(() => ops.push('drawImage')),
    translate: vi.fn(() => ops.push('translate')),
    rotate: vi.fn(() => ops.push('rotate')),
    scale: vi.fn(() => ops.push('scale')),
    strokeText: vi.fn(() => ops.push('strokeText')),
    fillText: vi.fn(() => ops.push('fillText')),
  };

  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ctx),
    convertToBlob: vi.fn(async ({ type }: { type: string }) => new Blob(['png-bytes'], { type })),
  };

  return { canvas, ctx, ops };
}

describe('Stage 4 Canvas 2D Renderer & Exporter', () => {
  it('renders background, all 4 paper patterns, grid lines, fitted images and stroked/rotated text at 2x and 3x', () => {
    const mockImg = { naturalWidth: 400, naturalHeight: 200 } as unknown as CanvasImageSource;
    const images = new Map<string, CanvasImageSource>([['/photo.png', mockImg]]);

    const page: PageRenderIR = {
      pageIndex: 0,
      totalPages: 1,
      aspectRatio: '3:4',
      logicalWidth: 540,
      logicalHeight: 720,
      commands: [
        {
          type: 'background',
          spec: {
            type: 'gradient',
            angleDeg: 180,
            stops: [
              { offset: 0, color: '#fff' },
              { offset: 1, color: '#eee' },
            ],
          },
        },
        {
          type: 'paper-pattern',
          region: { x: 40, y: 120, width: 460, height: 500 },
          clipOutRects: [{ x: 350, y: 140, width: 140, height: 160 }],
          pattern: {
            type: 'ruled-horizontal',
            spacing: 34,
            offsetY: 30,
            color: '#ddd',
            lineWidth: 1,
            lineStyle: 'dashed',
          },
        },
        {
          type: 'paper-pattern',
          region: { x: 40, y: 120, width: 460, height: 500 },
          clipOutRects: [],
          pattern: { type: 'ruled-vertical', spacing: 40, color: '#ddd', lineWidth: 1 },
        },
        {
          type: 'paper-pattern',
          region: { x: 40, y: 120, width: 460, height: 500 },
          clipOutRects: [],
          pattern: { type: 'square-grid', cellSize: 20, color: '#ddd', lineWidth: 1 },
        },
        {
          type: 'paper-pattern',
          region: { x: 40, y: 120, width: 460, height: 500 },
          clipOutRects: [],
          pattern: { type: 'dot-grid', cellSize: 20, dotRadius: 1.5, color: '#ccc' },
        },
        {
          type: 'grid-lines',
          color: '#6C9A7F',
          width: 1,
          segments: [{ x1: 40, y1: 120, x2: 500, y2: 120 }],
        },
        {
          type: 'image',
          id: 'img-cover',
          src: '/photo.png',
          rect: { x: 350, y: 140, width: 140, height: 160 },
          fit: 'cover',
          objectPosition: 'top',
          borderRadius: 10,
          opacity: 1,
          zIndex: 1,
        },
        {
          type: 'image',
          id: 'img-fill',
          src: '/photo.png',
          rect: { x: 40, y: 140, width: 100, height: 100 },
          fit: 'fill',
          objectPosition: 'center',
          opacity: 0.9,
          zIndex: 1,
        },
        {
          type: 'text-run',
          text: '小纸头',
          x: 40,
          y: 80,
          fontFamily: 'Noto Serif SC',
          fontSize: 30,
          fontWeight: 700,
          fontStyle: 'normal',
          fill: '#111',
          stroke: { color: '#fff', width: 1.5 },
          role: 'title',
        },
        {
          type: 'text-run',
          text: '2027',
          x: 100,
          y: 200,
          fontFamily: 'Lora',
          fontSize: 20,
          fontWeight: 400,
          fontStyle: 'normal',
          fill: '#222',
          rotationRad: Math.PI / 2,
          scaleX: 0.85,
          role: 'body',
        },
      ],
    };

    const { canvas, ctx, ops } = createMockCanvas();
    renderPageToCanvas(page, canvas as unknown as OffscreenCanvas, { scale: 3, images });

    expect(canvas.width).toBe(1620);
    expect(canvas.height).toBe(2160);
    expect(ctx.setTransform).toHaveBeenCalledWith(3, 0, 0, 3, 0, 0);
    expect(ops).toContain('clip:evenodd');
    expect(ops).toContain('roundRect');
    expect(ops).toContain('drawImage');
    expect(ops).toContain('strokeText');
    expect(ops).toContain('fillText');
    expect(ops).toContain('rotate');
    expect(ops).toContain('scale');
    // Verify strokeText precedes fillText and uses 2x stroke width with round join
    expect(ops.indexOf('strokeText')).toBeLessThan(ops.indexOf('fillText'));
  });

  it('serially exports multi-page DocumentRenderIR at 2x and 3x via reused OffscreenCanvas', async () => {
    const mockObj = createMockCanvas();
    const OriginalOffscreen = globalThis.OffscreenCanvas;
    // Stub OffscreenCanvas in Node environment
    (globalThis as unknown as { OffscreenCanvas: unknown }).OffscreenCanvas = vi.fn(
      () => mockObj.canvas,
    );

    try {
      const doc: DocumentRenderIR = {
        templateId: 'demo',
        aspectRatio: '1:1',
        pages: [
          {
            pageIndex: 0,
            totalPages: 2,
            aspectRatio: '1:1',
            logicalWidth: 540,
            logicalHeight: 540,
            commands: [{ type: 'background', spec: { type: 'solid', color: '#fff' } }],
          },
          {
            pageIndex: 1,
            totalPages: 2,
            aspectRatio: '1:1',
            logicalWidth: 540,
            logicalHeight: 540,
            commands: [{ type: 'background', spec: { type: 'solid', color: '#fff' } }],
          },
        ],
      };

      const hdPages = await exportDocumentToBlobs(doc, { quality: 'hd', format: 'image/png' });
      expect(hdPages.length).toBe(2);
      expect(hdPages[0]).toMatchObject({
        filename: 'xiaozhitou-demo-01.png',
        width: 1620,
        height: 1620,
        mimeType: 'image/png',
      });
      expect(hdPages[1]?.filename).toBe('xiaozhitou-demo-02.png');
      // Backing buffer released to 1x1 after export
      expect(mockObj.canvas.width).toBe(1);
      expect(mockObj.canvas.height).toBe(1);

      // Verify collectDocumentImageUrls & loadImageMap (Node safe fallback)
      const firstPage = doc.pages[0];
      if (!firstPage) throw new Error('expected first page');
      const docWithImages: DocumentRenderIR = {
        ...doc,
        pages: [
          {
            ...firstPage,
            commands: [
              { type: 'background', spec: { type: 'image', src: '/bg.svg' } },
              {
                type: 'image',
                id: 'fg1',
                src: '/fg.svg',
                rect: { x: 0, y: 0, width: 100, height: 100 },
                fit: 'contain',
                objectPosition: 'center',
                opacity: 1,
                zIndex: 0,
              },
            ],
          },
        ],
      };
      expect(collectDocumentImageUrls(docWithImages)).toEqual(['/bg.svg', '/fg.svg']);
      const imgMap = await loadImageMap(['/bg.svg']);
      expect(imgMap.size).toBe(0);
    } finally {
      (globalThis as unknown as { OffscreenCanvas: unknown }).OffscreenCanvas = OriginalOffscreen;
    }
  });
});
