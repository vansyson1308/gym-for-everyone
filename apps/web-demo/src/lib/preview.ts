/** Preview sets (joint coordinates of dev clips, built by prepare-assets). */
import { LANDMARK_COUNT, type PoseFrame, type PoseSource } from '@gfe/core';
import { bodyExtent, unionExtent, type Extent } from '@gfe/avatar';
import { postureFor } from './stage';

export type PreviewSetInfo = {
  id: string;
  clip: string;
  exercise: string;
  targetReps?: number;
  targetHoldSec?: number;
  /** R14-web: labels checked; else `noForm` says why form is not judged. */
  formChecked?: boolean;
  noForm?: 'angle' | 'unlabelled';
  basis?: { vi: string; en: string };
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
 * The person stops moving at clip time `ms`: every later frame repeats the
 * pose of the last frame at or before `ms`, at its own time. For the
 * screenshot of the "counting again" note (ADR-0020): a rep, then nothing.
 */
export function freezeAt(
  frames: readonly PoseFrame[],
  ms: number
): PoseFrame[] {
  let still: PoseFrame | null = null;
  return frames.map((f) => {
    if (f.t <= ms || !still) {
      still = f;
      return f;
    }
    return { ...still, t: f.t };
  });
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

/**
 * The body's typical extent over a clip, for the stage (R14-web, MS-15):
 * unions of 2.5 s windows (what the live framing sees), the median one by
 * size. Frames are sampled every 100 ms.
 */
export function clipExtent(
  frames: readonly PoseFrame[],
  exercise: string,
  minVis = 0.5
): Extent | null {
  if (!frames.length) return null;
  const aspect = frames[0]!.width / frames[0]!.height;
  const lying = postureFor(exercise) === 'lying';
  const ex: { t: number; e: Extent }[] = [];
  let next = -Infinity;
  for (const f of frames) {
    if (f.t < next) continue;
    next = f.t + 100;
    const e = bodyExtent(f.lm, aspect, { minVis });
    if (e) ex.push({ t: f.t, e });
  }
  if (!ex.length) return null;
  const wins: Extent[] = [];
  for (let i = 0; i < ex.length; i += 5) {
    const t0 = ex[i]!.t;
    const u = unionExtent(
      ex.filter((x) => x.t >= t0 && x.t < t0 + 2500).map((x) => x.e)
    );
    if (u) wins.push(u);
  }
  const size = (e: Extent) => (lying ? e.x1 - e.x0 : e.y1 - e.y0);
  wins.sort((a, b) => size(a) - size(b));
  return wins[Math.floor(wins.length / 2)] ?? null;
}
