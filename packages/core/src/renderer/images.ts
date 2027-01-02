// SPDX-License-Identifier: Apache-2.0

import type { DocumentRenderIR } from '../ir/render.js';

/**
 * Extracts all unique image URLs referenced by background and foreground ImageDrawCommands
 * across every page of a DocumentRenderIR.
 */
export function collectDocumentImageUrls(doc: DocumentRenderIR): string[] {
  const urls = new Set<string>();
  for (const page of doc.pages) {
    for (const cmd of page.commands) {
      if (cmd.type === 'image') {
        urls.add(cmd.src);
      } else if (cmd.type === 'background' && cmd.spec.type === 'image') {
        urls.add(cmd.spec.src);
      }
    }
  }
  return Array.from(urls);
}

/**
 * Preloads browser HTMLImageElements for all unique URLs into a Map suitable for
 * renderPageToCanvas() and exportDocumentToBlobs().
 */
export async function loadImageMap(
  urls: readonly string[],
  existingCache?: Map<string, CanvasImageSource>,
): Promise<Map<string, CanvasImageSource>> {
  const result = new Map<string, CanvasImageSource>(existingCache);
  if (typeof Image === 'undefined') {
    return result;
  }

  const pending = urls.filter((url) => !result.has(url));
  await Promise.all(
    pending.map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            result.set(url, img);
            resolve();
          };
          img.onerror = () => {
            // Non-fatal: missing image simply skips drawImage without crashing layout/export
            resolve();
          };
          img.src = url;
        }),
    ),
  );

  return result;
}
