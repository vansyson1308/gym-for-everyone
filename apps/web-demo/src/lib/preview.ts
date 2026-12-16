/** Preview sets (joint coordinates of dev clips, built by prepare-assets). */
import { LANDMARK_COUNT, type PoseFrame, type PoseSource } from '@gfe/core';

export type PreviewSetInfo = {
  id: string;
  clip: string;
  exercise: string;
  targetReps?: number;
  targetHoldSec?: number;
  title: { vi: string; en: string };
  frames: number;
  durationMs: number;
  source: {
    license: string | null;
    licensePage: string | null;
    author: string | null;
  };
};

export type PreviewData = {
  id: string;
  src: PoseSource;
  width: number;
  height: number;
  frames: number[][];
};

export async function loadIndex(): Promise<PreviewSetInfo[]> {
  const r = await fetch('data/preview/index.json');
  return ((await r.json()) as { sets: PreviewSetInfo[] }).sets;
}

export async function loadFrames(id: string): Promise<PoseFrame[]> {
  const r = await fetch(`data/preview/${id}.json`);
  return toFrames((await r.json()) as PreviewData);
}

/** Rows `[t, x, y, v × 33]` → frames. */
export function toFrames(d: PreviewData): PoseFrame[] {
  return d.frames.map((row) => {
    const lm = [];
    for (let i = 0; i < LANDMARK_COUNT; i++) {
      lm.push({ x: row[1 + 3 * i]!, y: row[2 + 3 * i]!, v: row[3 + 3 * i]! });
    }
    return {
      t: row[0]!,
      lm,
      src: d.src,
      width: d.width,
      height: d.height,
      mirrored: false,
    };
  });
}

/**
 * Keeps frames at most `fps` per second (a slow device, honestly: the
 * frames really are dropped before the core sees them).
 */
export function decimate(
  frames: readonly PoseFrame[],
  fps: number
): PoseFrame[] {
  const step = 1000 / fps;
  const out: PoseFrame[] = [];
  let next = -Infinity;
  for (const f of frames) {
    if (f.t >= next) {
      out.push(f);
      next = (out.length === 1 ? f.t : next) + step;
    }
  }
  return out;
}

/**
 * The region the body occupies over the whole clip (2nd to 98th percentile
 * of seen body joints, padded), for a steady zoom on the dark stage.
 */
export function clipBox(
  frames: readonly PoseFrame[],
  minVis = 0.5,
  pad = 0.15
): { x0: number; y0: number; x1: number; y1: number } | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const f of frames) {
    for (let i = 0; i < f.lm.length; i++) {
      const p = f.lm[i]!;
      if (i === 0 || i >= 11) {
        if (p.v >= minVis) {
          xs.push(p.x);
          ys.push(p.y);
        }
      }
    }
  }
  if (xs.length < 10) return null;
  const q = (a: number[], f: number) =>
    a[Math.min(a.length - 1, Math.floor(f * a.length))]!;
  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  const x0 = q(xs, 0.02);
  const x1 = q(xs, 0.98);
  const y0 = q(ys, 0.02);
  const y1 = q(ys, 0.98);
  // Extra room for the head circle drawn around the nose.
  const px = (x1 - x0) * pad + 0.06;
  const py = (y1 - y0) * pad + 0.06;
  return { x0: x0 - px, y0: y0 - py, x1: x1 + px, y1: y1 + py };
}
