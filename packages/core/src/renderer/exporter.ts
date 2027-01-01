// SPDX-License-Identifier: Apache-2.0

import type { DocumentRenderIR } from '../ir/render.js';
import { EXPORT_SCALES, type ExportQuality } from '../presets/canvas.js';
import { renderPageToCanvas } from './canvas2d.js';

export type ExportImageFormat = 'image/png' | 'image/jpeg' | 'image/webp';

export interface ExportDocumentOptions {
  readonly quality: ExportQuality;
  readonly format?: ExportImageFormat;
  readonly imageQuality?: number;
  readonly filenamePrefix?: string;
  readonly images?: ReadonlyMap<string, CanvasImageSource>;
}

export interface ExportedPageBlob {
  readonly pageIndex: number;
  readonly totalPages: number;
  readonly filename: string;
  readonly width: number;
  readonly height: number;
  readonly mimeType: ExportImageFormat;
  readonly blob: Blob;
}

/**
 * Pluggable export adapter interface (Web browser download / mobile share / App WebView JSBridge).
 */
export interface ExportAdapter {
  savePages(pages: readonly ExportedPageBlob[]): Promise<void>;
}

function extensionForMime(mime: ExportImageFormat): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/webp':
      return 'webp';
    default:
      return 'png';
  }
}

async function canvasToBlob(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  mimeType: ExportImageFormat,
  quality?: number,
): Promise<Blob> {
  if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
    return canvas.convertToBlob({ type: mimeType, quality });
  }
  return new Promise<Blob>((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas toBlob() returned null.'));
      },
      mimeType,
      quality,
    );
  });
}

/**
 * Serially renders and exports every page of DocumentRenderIR by reusing a single offscreen canvas,
 * keeping peak mobile browser memory safely bounded (ADR-008).
 */
export async function exportDocumentToBlobs(
  doc: DocumentRenderIR,
  options: ExportDocumentOptions,
): Promise<ExportedPageBlob[]> {
  const scale = EXPORT_SCALES[options.quality];
  const mimeType: ExportImageFormat = options.format ?? 'image/png';
  const ext = extensionForMime(mimeType);
  const prefix = options.filenamePrefix ?? `xiaozhitou-${doc.templateId}`;

  const canvas: HTMLCanvasElement | OffscreenCanvas =
    typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1);

  const results: ExportedPageBlob[] = [];
  for (const page of doc.pages) {
    renderPageToCanvas(page, canvas, { scale, images: options.images });
    const blob = await canvasToBlob(canvas, mimeType, options.imageQuality);
    const pageNum = String(page.pageIndex + 1).padStart(2, '0');
    results.push({
      pageIndex: page.pageIndex,
      totalPages: page.totalPages,
      filename: `${prefix}-${pageNum}.${ext}`,
      width: canvas.width,
      height: canvas.height,
      mimeType,
      blob,
    });
  }

  // Release backing buffer promptly for mobile Safari memory hygiene
  canvas.width = 1;
  canvas.height = 1;

  return results;
}
