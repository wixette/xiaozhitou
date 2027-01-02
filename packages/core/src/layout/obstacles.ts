// SPDX-License-Identifier: Apache-2.0

import type {
  ForegroundImageSpec,
  ObstacleShape,
  Padding,
  Point,
  Rect,
} from '../schema/template.js';

export interface HorizontalSlot {
  readonly x: number;
  readonly width: number;
}

export interface HorizontalInterval {
  readonly left: number;
  readonly right: number;
}

export function normalizeImageMargin(margin: number | Padding | undefined): Padding {
  if (typeof margin === 'number') {
    return { top: margin, right: margin, bottom: margin, left: margin };
  }
  if (margin) return margin;
  return { top: 12, right: 12, bottom: 12, left: 12 };
}

export function matchesForegroundPageScope(
  scope: ForegroundImageSpec['pageScope'],
  pageIndex: number,
  totalPages?: number,
): boolean {
  switch (scope) {
    case 'all':
      return true;
    case 'first':
      return pageIndex === 0;
    case 'last':
      return totalPages !== undefined && pageIndex === totalPages - 1;
    case 'middle':
      return totalPages !== undefined ? pageIndex > 0 && pageIndex < totalPages - 1 : pageIndex > 0;
  }
}

/**
 * Picks a deterministic image URL from a ForegroundImageSpec source ('single' or 'pool').
 */
export function resolveForegroundImageSrc(img: ForegroundImageSpec, seed = 0): string {
  if (img.source.type === 'single') return img.source.src;
  const idx = Math.abs(Math.floor(seed)) % img.source.srcs.length;
  return img.source.srcs[idx] as string;
}

function rectBandIntersection(
  rect: Rect,
  margin: Padding,
  yTop: number,
  yBottom: number,
): HorizontalInterval | null {
  const obsTop = rect.y - margin.top;
  const obsBottom = rect.y + rect.height + margin.bottom;
  if (yBottom <= obsTop + 0.001 || yTop >= obsBottom - 0.001) {
    return null;
  }
  return {
    left: rect.x - margin.left,
    right: rect.x + rect.width + margin.right,
  };
}

function circleBandIntersection(
  cx: number,
  cy: number,
  radius: number,
  margin: Padding,
  yTop: number,
  yBottom: number,
): HorizontalInterval | null {
  const vertPad = Math.max(margin.top, margin.bottom);
  const horizPad = Math.max(margin.left, margin.right);
  const effRadiusY = radius + vertPad;
  const effRadiusX = radius + horizPad;

  if (yBottom <= cy - effRadiusY + 0.001 || yTop >= cy + effRadiusY - 0.001) {
    return null;
  }

  // Closest vertical distance from band [yTop, yBottom] to circle center cy gives the widest chord
  const dy =
    yTop <= cy && cy <= yBottom ? 0 : Math.min(Math.abs(yTop - cy), Math.abs(yBottom - cy));
  const normalizedY = Math.min(1, dy / effRadiusY);
  const dx = effRadiusX * Math.sqrt(Math.max(0, 1 - normalizedY * normalizedY));
  if (dx <= 0.001) return null;

  return {
    left: cx - dx,
    right: cx + dx,
  };
}

function polygonBandIntersection(
  points: readonly Point[],
  margin: Padding,
  yTop: number,
  yBottom: number,
): HorizontalInterval | null {
  if (points.length < 3) return null;

  const bandTop = yTop - margin.bottom;
  const bandBottom = yBottom + margin.top;

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;

  const recordX = (x: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  };

  for (let i = 0; i < points.length; i += 1) {
    const p1 = points[i] as Point;
    const p2 = points[(i + 1) % points.length] as Point;

    // Vertices inside the expanded band
    if (p1.y >= bandTop && p1.y <= bandBottom) {
      recordX(p1.x);
    }

    // Edge intersections with bandTop and bandBottom
    const dy = p2.y - p1.y;
    if (Math.abs(dy) < 1e-6) continue;

    for (const scanY of [bandTop, bandBottom]) {
      const t = (scanY - p1.y) / dy;
      if (t >= 0 && t <= 1) {
        recordX(p1.x + t * (p2.x - p1.x));
      }
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || maxX <= minX) {
    return null;
  }

  return {
    left: minX - margin.left,
    right: maxX + margin.right,
  };
}

/**
 * Computes the horizontal blocked X interval [left, right] for a single ObstacleShape
 * intersecting the vertical text band [yTop, yBottom].
 */
export function computeObstacleHorizontalSpan(
  obstacle: ObstacleShape,
  margin: Padding,
  yTop: number,
  yBottom: number,
): HorizontalInterval | null {
  switch (obstacle.type) {
    case 'rect':
      return rectBandIntersection(obstacle.rect, margin, yTop, yBottom);
    case 'circle':
      return circleBandIntersection(
        obstacle.cx,
        obstacle.cy,
        obstacle.radius,
        margin,
        yTop,
        yBottom,
      );
    case 'polygon':
      return polygonBandIntersection(obstacle.points, margin, yTop, yBottom);
  }
}

/**
 * Computes the single continuous available horizontal text slot [x, width] for a line band
 * [yTop, yBottom] inside bodyRect given active foreground images (ADR-004 single-side wrap).
 *
 * Returns `null` if the row is blocked by a `skip` image or if remaining slot width < minSlotWidth.
 */
export function computeHorizontalLineSlot(
  bodyRect: Rect,
  yTop: number,
  yBottom: number,
  activeImages: readonly ForegroundImageSpec[],
  minSlotWidth: number,
): HorizontalSlot | null {
  let slotLeft = bodyRect.x;
  let slotRight = bodyRect.x + bodyRect.width;

  for (const img of activeImages) {
    if (img.interaction === 'overlay') continue;

    const margin = normalizeImageMargin(img.margin);
    const obstacle: ObstacleShape = img.obstacle ?? { type: 'rect', rect: img.renderRect };
    const span = computeObstacleHorizontalSpan(obstacle, margin, yTop, yBottom);
    if (!span) continue;

    if (img.interaction === 'skip') {
      return null;
    }

    // interaction === 'wrap' (ADR-004: anchored to left or right side of bodyRect)
    if (img.wrapSide === 'left') {
      slotLeft = Math.max(slotLeft, span.right);
    } else if (img.wrapSide === 'right') {
      slotRight = Math.min(slotRight, span.left);
    }
  }

  const width = Math.round((slotRight - slotLeft) * 1000) / 1000;
  if (width < minSlotWidth) {
    return null;
  }

  return {
    x: Math.round(slotLeft * 1000) / 1000,
    width,
  };
}
