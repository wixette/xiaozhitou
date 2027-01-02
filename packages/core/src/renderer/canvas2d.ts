// SPDX-License-Identifier: Apache-2.0

import { formatCssFont } from '../fonts/registry.js';
import type {
  BackgroundCommand,
  GridLinesCommand,
  ImageDrawCommand,
  PageRenderIR,
  PaperPatternCommand,
  TextRunCommand,
} from '../ir/render.js';
import type { ImageFitMode, ImagePosition, Rect } from '../schema/template.js';

export interface RenderCanvasOptions {
  readonly scale?: 1 | 2 | 3;
  readonly images?: ReadonlyMap<string, CanvasImageSource>;
}

function getSourceDimensions(img: CanvasImageSource): { width: number; height: number } {
  if ('naturalWidth' in img && typeof img.naturalWidth === 'number' && img.naturalWidth > 0) {
    return {
      width: img.naturalWidth,
      height: (img as HTMLImageElement).naturalHeight,
    };
  }
  const w = 'width' in img && typeof img.width === 'number' ? img.width : 1;
  const h = 'height' in img && typeof img.height === 'number' ? img.height : 1;
  return { width: w, height: h };
}

function computePositionFactor(pos: ImagePosition): { ax: number; ay: number } {
  switch (pos) {
    case 'top':
      return { ax: 0.5, ay: 0 };
    case 'bottom':
      return { ax: 0.5, ay: 1 };
    case 'left':
      return { ax: 0, ay: 0.5 };
    case 'right':
      return { ax: 1, ay: 0.5 };
    default:
      return { ax: 0.5, ay: 0.5 };
  }
}

function drawFittedImage(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  img: CanvasImageSource,
  rect: Rect,
  fit: ImageFitMode,
  position: ImagePosition,
  borderRadius?: number,
): void {
  const { width: srcW, height: srcH } = getSourceDimensions(img);
  if (srcW <= 0 || srcH <= 0) return;

  ctx.save();
  if (borderRadius && borderRadius > 0 && typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.width, rect.height, borderRadius);
    ctx.clip();
  } else {
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.width, rect.height);
    ctx.clip();
  }

  if (fit === 'fill') {
    ctx.drawImage(img, rect.x, rect.y, rect.width, rect.height);
    ctx.restore();
    return;
  }

  const { ax, ay } = computePositionFactor(position);
  const scale =
    fit === 'cover'
      ? Math.max(rect.width / srcW, rect.height / srcH)
      : Math.min(rect.width / srcW, rect.height / srcH);

  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const drawX = rect.x + (rect.width - drawW) * ax;
  const drawY = rect.y + (rect.height - drawH) * ay;

  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();
}

function drawBackground(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  cmd: BackgroundCommand,
  width: number,
  height: number,
  images?: ReadonlyMap<string, CanvasImageSource>,
): void {
  const { spec } = cmd;
  if (spec.type === 'solid') {
    ctx.fillStyle = spec.color;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (spec.type === 'gradient') {
    const rad = ((spec.angleDeg - 90) * Math.PI) / 180;
    const cx = width / 2;
    const cy = height / 2;
    const halfLen = (Math.abs(width * Math.cos(rad)) + Math.abs(height * Math.sin(rad))) / 2;
    const x0 = cx - Math.cos(rad) * halfLen;
    const y0 = cy - Math.sin(rad) * halfLen;
    const x1 = cx + Math.cos(rad) * halfLen;
    const y1 = cy + Math.sin(rad) * halfLen;
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const stop of spec.stops) {
      grad.addColorStop(stop.offset, stop.color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  const img = images?.get(spec.src);
  if (img) {
    ctx.save();
    ctx.globalAlpha = spec.opacity ?? 1;
    drawFittedImage(
      ctx,
      img,
      { x: 0, y: 0, width, height },
      spec.fit ?? 'cover',
      spec.objectPosition ?? 'center',
    );
    ctx.restore();
  }
}

function drawPaperPattern(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  cmd: PaperPatternCommand,
): void {
  const { region, clipOutRects, pattern } = cmd;
  ctx.save();

  // Clip to region while punching out clipOutRects via even-odd fill rule
  ctx.beginPath();
  ctx.rect(region.x, region.y, region.width, region.height);
  for (const cutout of clipOutRects) {
    ctx.rect(cutout.x, cutout.y, cutout.width, cutout.height);
  }
  ctx.clip('evenodd');

  if (pattern.type === 'dot-grid') {
    ctx.fillStyle = pattern.color;
    const step = pattern.cellSize;
    for (let y = region.y + step / 2; y <= region.y + region.height; y += step) {
      for (let x = region.x + step / 2; x <= region.x + region.width; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, pattern.dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  ctx.strokeStyle = pattern.color;
  ctx.lineWidth = pattern.lineWidth;
  if (pattern.lineStyle === 'dashed') {
    ctx.setLineDash([4, 4]);
  }

  ctx.beginPath();
  if (pattern.type === 'ruled-horizontal') {
    const startY = region.y + (pattern.offsetY ?? pattern.spacing);
    for (let y = startY; y <= region.y + region.height + 0.5; y += pattern.spacing) {
      ctx.moveTo(region.x, y);
      ctx.lineTo(region.x + region.width, y);
    }
  } else if (pattern.type === 'ruled-vertical') {
    const startX = region.x + region.width - (pattern.offsetX ?? pattern.spacing);
    for (let x = startX; x >= region.x - 0.5; x -= pattern.spacing) {
      ctx.moveTo(x, region.y);
      ctx.lineTo(x, region.y + region.height);
    }
  } else if (pattern.type === 'square-grid') {
    const step = pattern.cellSize;
    for (let x = region.x; x <= region.x + region.width + 0.5; x += step) {
      ctx.moveTo(x, region.y);
      ctx.lineTo(x, region.y + region.height);
    }
    for (let y = region.y; y <= region.y + region.height + 0.5; y += step) {
      ctx.moveTo(region.x, y);
      ctx.lineTo(region.x + region.width, y);
    }
  }
  ctx.stroke();
  ctx.restore();
}

function drawGridLines(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  cmd: GridLinesCommand,
): void {
  ctx.save();
  ctx.strokeStyle = cmd.color;
  ctx.lineWidth = cmd.width;
  ctx.lineCap = 'square';
  ctx.beginPath();
  for (const seg of cmd.segments) {
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
  }
  ctx.stroke();
  ctx.restore();
}

function drawForegroundImage(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  cmd: ImageDrawCommand,
  images?: ReadonlyMap<string, CanvasImageSource>,
): void {
  const img = images?.get(cmd.src);
  if (!img) return;
  ctx.save();
  ctx.globalAlpha = cmd.opacity;
  drawFittedImage(ctx, img, cmd.rect, cmd.fit, cmd.objectPosition, cmd.borderRadius);
  ctx.restore();
}

function drawTextRun(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  cmd: TextRunCommand,
): void {
  ctx.save();
  ctx.font = formatCssFont(cmd.fontFamily, cmd.fontSize, cmd.fontWeight, cmd.fontStyle);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  if (cmd.rotationRad || (cmd.scaleX !== undefined && cmd.scaleX !== 1)) {
    ctx.translate(cmd.x, cmd.y);
    if (cmd.rotationRad) ctx.rotate(cmd.rotationRad);
    if (cmd.scaleX !== undefined && cmd.scaleX !== 1) ctx.scale(cmd.scaleX, 1);

    if (cmd.stroke) {
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = cmd.stroke.width * 2;
      ctx.strokeStyle = cmd.stroke.color;
      ctx.strokeText(cmd.text, 0, 0);
    }
    ctx.fillStyle = cmd.fill;
    ctx.fillText(cmd.text, 0, 0);
  } else {
    if (cmd.stroke) {
      // CJK-safe stroke: double width + round join before fill so inner stroke never eats thin glyphs
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = cmd.stroke.width * 2;
      ctx.strokeStyle = cmd.stroke.color;
      ctx.strokeText(cmd.text, cmd.x, cmd.y);
    }
    ctx.fillStyle = cmd.fill;
    ctx.fillText(cmd.text, cmd.x, cmd.y);
  }

  ctx.restore();
}

/**
 * Renders a single PageRenderIR onto an HTMLCanvasElement or OffscreenCanvas at 1x, 2x, or 3x scale.
 * Live preview and high-res export share this exact code path (ADR-001 & ADR-008).
 */
export function renderPageToCanvas(
  page: PageRenderIR,
  canvas: HTMLCanvasElement | OffscreenCanvas,
  options: RenderCanvasOptions = {},
): void {
  const scale = options.scale ?? 2;
  const targetWidth = Math.round(page.logicalWidth * scale);
  const targetHeight = Math.round(page.logicalHeight * scale);

  if (canvas.width !== targetWidth) canvas.width = targetWidth;
  if (canvas.height !== targetHeight) canvas.height = targetHeight;

  const ctx = canvas.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas rendering context.');
  }

  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, page.logicalWidth, page.logicalHeight);

  for (const cmd of page.commands) {
    switch (cmd.type) {
      case 'background':
        drawBackground(ctx, cmd, page.logicalWidth, page.logicalHeight, options.images);
        break;
      case 'paper-pattern':
        drawPaperPattern(ctx, cmd);
        break;
      case 'grid-lines':
        drawGridLines(ctx, cmd);
        break;
      case 'image':
        drawForegroundImage(ctx, cmd, options.images);
        break;
      case 'text-run':
        drawTextRun(ctx, cmd);
        break;
    }
  }
}
