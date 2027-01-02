// SPDX-License-Identifier: Apache-2.0

import { isCjkClosePunct, isCjkOpenPunct } from '../tokenizer/segmenter.js';
import type { LaidOutLine, LaidOutRun } from './types.js';

/**
 * CLREQ consecutive full-width CJK punctuation compression pairs.
 * Returns the visual overlap squeeze ratio (in em) to tighten excess whitespace between
 * adjacent full-width CJK punctuation glyphs (e.g., `》，“`, `），`, `。”`, `：「`, `》：`).
 */
export function getConsecutivePunctSqueezeEm(prevChar: string, nextChar: string): number {
  const prevClose = isCjkClosePunct(prevChar);
  const nextClose = isCjkClosePunct(nextChar);
  const prevOpen = isCjkOpenPunct(prevChar);
  const nextOpen = isCjkOpenPunct(nextChar);

  // Closing punct followed by opening punct (e.g., `，“`, `。「`, `）：` -> `：《`)
  if (prevClose && nextOpen) return 0.42;
  // Closing punct followed by closing punct (e.g., `》,`, `）。`, `”，`)
  if (prevClose && nextClose) return 0.38;
  // Opening punct followed by opening punct (e.g., `（《`, `“「`)
  if (prevOpen && nextOpen) return 0.38;
  return 0;
}

/**
 * Applies CLREQ consecutive full-width punctuation compression across a laid-out line.
 * Splits CJK runs only at compressible punctuation boundaries so Canvas 2D renders tight,
 * publication-grade Chinese punctuation pairs without requiring OpenType `halt`/`chws` support.
 */
export function applyPunctuationSqueeze(line: LaidOutLine, enabled: boolean): LaidOutLine {
  if (!enabled || line.runs.length === 0) return line;

  const newRuns: LaidOutRun[] = [];
  let cumulativeShift = 0;
  let prevLastChar = '';

  for (const run of line.runs) {
    if (run.script !== 'cjk' || run.text.length === 0) {
      newRuns.push({
        ...run,
        xOffset: Math.round((run.xOffset - cumulativeShift) * 1000) / 1000,
      });
      prevLastChar = [...run.text].at(-1) ?? '';
      continue;
    }

    const chars = [...run.text];
    const avgCharWidth = chars.length > 0 ? run.width / chars.length : run.fontSize;

    // Check cross-run boundary with previous run's trailing char
    const firstChar = chars[0] as string;
    if (prevLastChar) {
      const boundarySqueeze = getConsecutivePunctSqueezeEm(prevLastChar, firstChar);
      if (boundarySqueeze > 0) {
        cumulativeShift += boundarySqueeze * run.fontSize;
      }
    }

    let chunkStart = 0;
    let chunkLocalX = 0;

    for (let i = 1; i < chars.length; i += 1) {
      const prev = chars[i - 1] as string;
      const cur = chars[i] as string;
      const squeezeEm = getConsecutivePunctSqueezeEm(prev, cur);
      if (squeezeEm > 0) {
        const pieceText = chars.slice(chunkStart, i).join('');
        const pieceWidth = (i - chunkStart) * avgCharWidth;
        newRuns.push({
          ...run,
          text: pieceText,
          xOffset: Math.round((run.xOffset + chunkLocalX - cumulativeShift) * 1000) / 1000,
          width: Math.round(pieceWidth * 1000) / 1000,
        });
        chunkLocalX += pieceWidth;
        cumulativeShift += squeezeEm * run.fontSize;
        chunkStart = i;
      }
    }

    const tailText = chars.slice(chunkStart).join('');
    const tailWidth = (chars.length - chunkStart) * avgCharWidth;
    newRuns.push({
      ...run,
      text: tailText,
      xOffset: Math.round((run.xOffset + chunkLocalX - cumulativeShift) * 1000) / 1000,
      width: Math.round(tailWidth * 1000) / 1000,
    });

    prevLastChar = chars[chars.length - 1] ?? '';
  }

  const last = newRuns[newRuns.length - 1];
  const newWidth = last ? Math.round((last.xOffset + last.width) * 1000) / 1000 : line.width;

  return {
    ...line,
    runs: newRuns,
    width: Math.max(0, newWidth),
  };
}

/**
 * Distributes remaining horizontal slack across CJK character boundaries and word spaces for
 * crisp editorial 'justify' alignment on non-final lines (keeping Latin words unbroken).
 */
export function expandJustifiedRuns(
  line: LaidOutLine,
  targetWidth: number,
  maxSlackRatio = 0.22,
): LaidOutLine {
  if (line.isParagraphEnd || line.runs.length === 0) return line;
  const slack = targetWidth - line.width;
  if (slack <= 0.5 || slack > targetWidth * maxSlackRatio) return line;

  // Split CJK runs into per-character units and Latin runs at space boundaries so slack spreads evenly
  interface Unit {
    readonly run: LaidOutRun;
    readonly text: string;
    readonly width: number;
    readonly xOffset: number;
  }

  const units: Unit[] = [];
  for (const run of line.runs) {
    if (run.script === 'cjk') {
      const chars = [...run.text];
      const charW = chars.length > 0 ? run.width / chars.length : run.width;
      for (let i = 0; i < chars.length; i += 1) {
        units.push({
          run,
          text: chars[i] as string,
          width: charW,
          xOffset: run.xOffset + i * charW,
        });
      }
    } else {
      // Split Latin runs on spaces while preserving intact words
      const parts = run.text.split(/( +)/).filter((p) => p.length > 0);
      if (parts.length <= 1) {
        units.push({ run, text: run.text, width: run.width, xOffset: run.xOffset });
      } else {
        const totalChars = run.text.length || 1;
        let offset = 0;
        for (const part of parts) {
          const w = (part.length / totalChars) * run.width;
          units.push({ run, text: part, width: w, xOffset: run.xOffset + offset });
          offset += w;
        }
      }
    }
  }

  // Only add stretch between visible units (skip attaching extra space before CJK close punct)
  const stretchableIndices: number[] = [];
  for (let i = 1; i < units.length; i += 1) {
    const cur = units[i] as Unit;
    if (cur.text.trim().length === 0) continue;
    if (cur.text.length === 1 && isCjkClosePunct(cur.text)) continue;
    stretchableIndices.push(i);
  }

  if (stretchableIndices.length === 0) return line;
  const extraPerGap = slack / stretchableIndices.length;
  const stretchSet = new Set(stretchableIndices);

  let accumulated = 0;
  const adjustedRuns: LaidOutRun[] = [];
  for (let i = 0; i < units.length; i += 1) {
    const u = units[i] as Unit;
    if (stretchSet.has(i)) {
      accumulated += extraPerGap;
    }
    adjustedRuns.push({
      ...u.run,
      text: u.text,
      xOffset: Math.round((u.xOffset + accumulated) * 1000) / 1000,
      width: Math.round(u.width * 1000) / 1000,
    });
  }

  const last = adjustedRuns[adjustedRuns.length - 1];
  const finalWidth = last ? Math.round((last.xOffset + last.width) * 1000) / 1000 : targetWidth;

  return {
    ...line,
    runs: adjustedRuns,
    width: finalWidth,
  };
}
