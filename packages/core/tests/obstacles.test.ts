// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  computeHorizontalLineSlot,
  computeObstacleHorizontalSpan,
  type ForegroundImageSpec,
  matchesForegroundPageScope,
  normalizeImageMargin,
  resolveForegroundImageSrc,
} from '../src/index.js';

const BODY_RECT = { x: 40, y: 120, width: 460, height: 520 };

describe('Stage 3A Single-Side Obstacle Solver (ADR-004)', () => {
  it('normalizes scalar and 4-side Padding margins and resolves single/pool image sources', () => {
    expect(normalizeImageMargin(undefined)).toEqual({ top: 12, right: 12, bottom: 12, left: 12 });
    expect(normalizeImageMargin(16)).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });
    expect(normalizeImageMargin({ top: 4, right: 8, bottom: 10, left: 14 })).toEqual({
      top: 4,
      right: 8,
      bottom: 10,
      left: 14,
    });

    const singleImg: ForegroundImageSpec = {
      id: 's1',
      source: { type: 'single', src: '/a.svg' },
      pageScope: 'first',
      renderRect: { x: 40, y: 140, width: 120, height: 120 },
      interaction: 'wrap',
      wrapSide: 'left',
    };
    const poolImg: ForegroundImageSpec = {
      ...singleImg,
      id: 'p1',
      source: { type: 'pool', srcs: ['/1.svg', '/2.svg', '/3.svg'] },
    };

    expect(resolveForegroundImageSrc(singleImg, 5)).toBe('/a.svg');
    expect(resolveForegroundImageSrc(poolImg, 0)).toBe('/1.svg');
    expect(resolveForegroundImageSrc(poolImg, 4)).toBe('/2.svg');

    expect(matchesForegroundPageScope('first', 0, 3)).toBe(true);
    expect(matchesForegroundPageScope('first', 1, 3)).toBe(false);
    expect(matchesForegroundPageScope('middle', 1, 3)).toBe(true);
    expect(matchesForegroundPageScope('middle', 2, 3)).toBe(false);
    expect(matchesForegroundPageScope('last', 2, 3)).toBe(true);
    expect(matchesForegroundPageScope('all', 1, 3)).toBe(true);
  });

  it('computes left and right rectangular wrap slots and respects margins', () => {
    const leftImg: ForegroundImageSpec = {
      id: 'left-rect',
      source: { type: 'single', src: '/left.svg' },
      pageScope: 'first',
      renderRect: { x: 40, y: 150, width: 140, height: 160 },
      interaction: 'wrap',
      wrapSide: 'left',
      margin: 14,
    };

    // Above obstacle -> full width
    expect(computeHorizontalLineSlot(BODY_RECT, 100, 130, [leftImg], 60)).toEqual({
      x: 40,
      width: 460,
    });

    // Intersecting obstacle -> shifted right to 40 + 140 + 14 = 194, remaining width = 500 - 194 = 306
    expect(computeHorizontalLineSlot(BODY_RECT, 160, 194, [leftImg], 60)).toEqual({
      x: 194,
      width: 306,
    });

    // Below obstacle (y >= 150 + 160 + 14 = 324) -> full width again
    expect(computeHorizontalLineSlot(BODY_RECT, 324, 358, [leftImg], 60)).toEqual({
      x: 40,
      width: 460,
    });

    const rightImg: ForegroundImageSpec = {
      id: 'right-rect',
      source: { type: 'single', src: '/right.svg' },
      pageScope: 'first',
      renderRect: { x: 360, y: 150, width: 140, height: 160 },
      interaction: 'wrap',
      wrapSide: 'right',
      margin: { top: 6, right: 0, bottom: 10, left: 16 },
    };

    // Intersecting right obstacle -> x stays 40, right shrinks to 360 - 16 = 344 -> width = 304
    expect(computeHorizontalLineSlot(BODY_RECT, 160, 194, [rightImg], 60)).toEqual({
      x: 40,
      width: 304,
    });
  });

  it('computes smooth varying chord widths for circular obstacles', () => {
    const circleImg: ForegroundImageSpec = {
      id: 'left-circle',
      source: { type: 'single', src: '/circle.svg' },
      pageScope: 'first',
      renderRect: { x: 40, y: 150, width: 160, height: 160 },
      interaction: 'wrap',
      wrapSide: 'left',
      margin: 10,
      obstacle: { type: 'circle', cx: 120, cy: 230, radius: 80 },
    };

    const topEdgeSlot = computeHorizontalLineSlot(BODY_RECT, 145, 165, [circleImg], 60);
    const midSlot = computeHorizontalLineSlot(BODY_RECT, 215, 245, [circleImg], 60);

    expect(topEdgeSlot).not.toBeNull();
    expect(midSlot).not.toBeNull();
    // Circle is widest at equator (cy=230), so midSlot has strictly smaller text width than near top edge
    expect((midSlot?.width ?? 0) < (topEdgeSlot?.width ?? 0)).toBe(true);
    // Equator blocked right edge = cx + (radius + margin) = 120 + 90 = 210 -> slot width = 500 - 210 = 290
    expect(midSlot).toEqual({ x: 210, width: 290 });
  });

  it('computes varying widths for convex polygon obstacles (triangle / slanted cutout)', () => {
    // Right-leaning triangle on the left side: wide at top (x: 40..200 at y=150), tapering to tip at bottom (x=40, y=310)
    const triSpanTop = computeObstacleHorizontalSpan(
      {
        type: 'polygon',
        points: [
          { x: 40, y: 150 },
          { x: 200, y: 150 },
          { x: 40, y: 310 },
        ],
      },
      { top: 0, right: 10, bottom: 0, left: 0 },
      150,
      180,
    );

    const triSpanBottom = computeObstacleHorizontalSpan(
      {
        type: 'polygon',
        points: [
          { x: 40, y: 150 },
          { x: 200, y: 150 },
          { x: 40, y: 310 },
        ],
      },
      { top: 0, right: 10, bottom: 0, left: 0 },
      270,
      300,
    );

    expect(triSpanTop).not.toBeNull();
    expect(triSpanBottom).not.toBeNull();
    expect((triSpanTop?.right ?? 0) > (triSpanBottom?.right ?? 0)).toBe(true);
    expect(triSpanTop?.right).toBeCloseTo(210, 3);
    expect(triSpanBottom?.right).toBeCloseTo(90, 3);
  });

  it('blocks entire row for skip interaction, ignores overlay, and filters overly narrow wrap slots', () => {
    const skipImg: ForegroundImageSpec = {
      id: 'skip-banner',
      source: { type: 'single', src: '/banner.svg' },
      pageScope: 'first',
      renderRect: { x: 100, y: 200, width: 300, height: 120 },
      interaction: 'skip',
      margin: 12,
    };

    expect(computeHorizontalLineSlot(BODY_RECT, 220, 250, [skipImg], 60)).toBeNull();
    expect(computeHorizontalLineSlot(BODY_RECT, 340, 370, [skipImg], 60)).toEqual({
      x: 40,
      width: 460,
    });

    const overlayImg: ForegroundImageSpec = {
      ...skipImg,
      id: 'bg-overlay',
      interaction: 'overlay',
    };
    expect(computeHorizontalLineSlot(BODY_RECT, 220, 250, [overlayImg], 60)).toEqual({
      x: 40,
      width: 460,
    });

    // Huge wrap image leaving only 40px (< minSlotWidth 60px) -> filtered out as null
    const hugeWrapImg: ForegroundImageSpec = {
      id: 'huge-wrap',
      source: { type: 'single', src: '/huge.svg' },
      pageScope: 'first',
      renderRect: { x: 40, y: 150, width: 410, height: 120 },
      interaction: 'wrap',
      wrapSide: 'left',
      margin: 10,
    };
    expect(computeHorizontalLineSlot(BODY_RECT, 160, 190, [hugeWrapImg], 60)).toBeNull();
  });
});
