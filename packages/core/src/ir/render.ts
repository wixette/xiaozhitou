// SPDX-License-Identifier: Apache-2.0

import type { AspectRatioId } from '../presets/canvas.js';
import type {
  BackgroundSpec,
  ImageFitMode,
  ImagePosition,
  PaperPatternKind,
  Rect,
  TextStrokeStyle,
} from '../schema/template.js';

export interface BackgroundCommand {
  readonly type: 'background';
  readonly spec: BackgroundSpec;
}

export interface PaperPatternCommand {
  readonly type: 'paper-pattern';
  readonly region: Rect;
  /** Safe rects of non-overlay foreground images to clip out via Canvas even-odd clip */
  readonly clipOutRects: readonly Rect[];
  readonly pattern: PaperPatternKind;
}

export interface ImageDrawCommand {
  readonly type: 'image';
  readonly id: string;
  readonly src: string;
  readonly rect: Rect;
  readonly fit: ImageFitMode;
  readonly objectPosition: ImagePosition;
  readonly borderRadius?: number;
  readonly opacity: number;
  readonly zIndex: number;
}

export interface LineSegment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface GridLinesCommand {
  readonly type: 'grid-lines';
  readonly color: string;
  readonly width: number;
  readonly segments: readonly LineSegment[];
}

export interface TextRunCommand {
  readonly type: 'text-run';
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly fontWeight: 400 | 500 | 600 | 700;
  readonly fontStyle: 'normal' | 'italic';
  readonly fill: string;
  readonly stroke?: TextStrokeStyle;
  /** Clockwise rotation in radians (used by vertical sideways Latin and curved titles) */
  readonly rotationRad?: number;
  /** Optional horizontal squeeze scale (used by vertical tate-chu-yoko) */
  readonly scaleX?: number;
  readonly role: 'title' | 'body' | 'page-number';
}

export type RenderCommand =
  BackgroundCommand | PaperPatternCommand | ImageDrawCommand | GridLinesCommand | TextRunCommand;

export interface PageRenderIR {
  readonly pageIndex: number;
  readonly totalPages: number;
  readonly aspectRatio: AspectRatioId;
  readonly logicalWidth: number;
  readonly logicalHeight: number;
  readonly commands: readonly RenderCommand[];
}

export interface DocumentRenderIR {
  readonly templateId: string;
  readonly aspectRatio: AspectRatioId;
  readonly pages: readonly PageRenderIR[];
}
