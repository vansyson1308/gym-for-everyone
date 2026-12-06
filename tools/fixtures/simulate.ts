/**
 * Real-pipeline simulation for `eval:fixtures` (ADR-0006 round 3, R09):
 * camera cadence with jitter, a detector that is busy L ms per frame and
 * drops frames meanwhile, seeded landmark noise, and source joint profiles.
 * Pure functions; the grid and its L values are fixed in ADR-0006 round 3
 * before any number was measured.
 */
/* eslint-disable no-bitwise -- mulberry32 PRNG and seed mixing are bit arithmetic. */
import {
  APPLE_VISION_MISSING,
  LANDMARK_COUNT,
  type Landmark,
  type PoseFrame,
} from '@gfe/core';

/** mulberry32: small seeded PRNG, uniform in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal from a uniform PRNG (Box-Muller). */
export function gaussian(rng: () => number): number {
  let u = 0;
  while (u === 0) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Derives independent streams for jitter and noise from one seed. */
const stream = (seed: number, salt: number) =>
  mulberry32((seed * 0x9e3779b1 + salt * 0x85ebca77) >>> 0);

export type PipelineCell = { cameraFps: number; busyMs: number };

/**
 * ADR-0006 round 3 "Mô phỏng nhịp thật": detection rate level → the
 * (camera fps, busy L ms) pairs that produce it. L comes from real-phone
 * numbers of R07/R08 (see the ADR table). A level passes when all its
 * cells pass.
 */
export const FPS_GRID: Readonly<Record<string, readonly PipelineCell[]>> = {
  '15': [
    { cameraFps: 30, busyMs: 59 },
    { cameraFps: 15, busyMs: 59 },
  ],
  '10': [{ cameraFps: 30, busyMs: 78 }],
  '7.5': [
    { cameraFps: 30, busyMs: 113 },
    { cameraFps: 15, busyMs: 78 },
  ],
  '5': [
    { cameraFps: 30, busyMs: 187 },
    { cameraFps: 15, busyMs: 142 },
  ],
};

export const FPS_LEVELS = ['15', '10', '7.5', '5'] as const;
export type FpsLevel = (typeof FPS_LEVELS)[number];

export const DEFAULT_JITTER = 0.2;
/** Seeds 1-10, fixed in ADR-0006 round 3. */
export const DEFAULT_SEEDS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** AR(1) correlation between consecutive processed frames (report only). */
export const AR1_RHO = 0.8;

/**
 * Index of the source frame nearest to `t` (frames sorted by t), searching
 * forward from `from`.
 */
function nearestFrom(
  frames: readonly { t: number }[],
  t: number,
  from: number
) {
  let i = Math.max(0, from);
  while (
    i + 1 < frames.length &&
    Math.abs(frames[i + 1]!.t - t) <= Math.abs(frames[i]!.t - t)
  ) {
    i++;
  }
  return i;
}

/**
 * The frames the core would see on a phone whose camera delivers
 * `cameraFps` frames/s (each arrival jittered by ±`jitter` of the frame
 * interval) and whose detector is busy `busyMs` per frame. A frame arriving
 * while busy is dropped; when free, the detector takes the next frame that
 * arrives (latest wins, no queue). Each camera frame carries the source frame
 * nearest in time, never an interpolated pose; a source frame already
 * processed is skipped. `t` stays the source frame's time (sensor time).
 */
export function simulatePipeline<T extends { t: number }>(
  frames: readonly T[],
  cell: PipelineCell,
  seed: number,
  jitter = DEFAULT_JITTER
): T[] {
  if (frames.length === 0) return [];
  if (!(cell.cameraFps > 0) || !(cell.busyMs >= 0)) {
    throw new Error(`bad pipeline cell ${JSON.stringify(cell)}`);
  }
  const rng = stream(seed, 1);
  const dt = 1000 / cell.cameraFps;
  const t0 = frames[0]!.t;
  const end = frames[frames.length - 1]!.t;
  const out: T[] = [];
  let freeAt = -Infinity;
  let src = 0;
  let lastSrc = -1;
  for (let k = 0; ; k++) {
    const nominal = t0 + k * dt;
    if (nominal > end + dt) break;
    // Draw for every camera frame so a seed gives the same arrivals
    // whatever the busy time.
    const arrive = nominal + (rng() * 2 - 1) * jitter * dt;
    if (arrive < freeAt) continue;
    src = nearestFrom(frames, arrive, src);
    if (src === lastSrc) continue;
    lastSrc = src;
    out.push(frames[src]!);
    freeAt = arrive + cell.busyMs;
  }
  return out;
}

/**
 * QC-R08's downsampling (for comparison only, not a gate): keep one source
 * frame every 1000/fps ms, each gap jittered by ±`jitter`, cumulative. Unlike
 * `simulatePipeline` it can give any rate, not only camera/n.
 */
export function downsample<T extends { t: number }>(
  frames: readonly T[],
  fps: number,
  seed: number,
  jitter = DEFAULT_JITTER
): T[] {
  if (!(fps > 0)) throw new Error(`bad fps ${fps}`);
  if (frames.length === 0) return [];
  const rng = stream(seed, 3);
  const gap = 1000 / fps;
  const out: T[] = [];
  let next = frames[0]!.t;
  let src = 0;
  let last = -1;
  const end = frames[frames.length - 1]!.t;
  while (next <= end) {
    src = nearestFrom(frames, next, src);
    if (src !== last) {
      out.push(frames[src]!);
      last = src;
    }
    next += gap * (1 + (rng() * 2 - 1) * jitter);
  }
  return out;
}

export type NoiseSpec = {
  /** Standard deviation, in normalized image units, of the noise on x and y. */
  sigma: number;
  /** AR(1) correlation between consecutive frames; 0 = white noise. */
  rho?: number;
};

/**
 * Adds seeded Gaussian noise to x and y of every joint of every frame
 * (normalized coordinates, ADR-0006 round 3 G5). With `rho`, the noise of
 * each coordinate is AR(1) with the same marginal sigma.
 */
export function addNoise(
  frames: readonly PoseFrame[],
  spec: NoiseSpec,
  seed: number
): PoseFrame[] {
  if (!(spec.sigma > 0)) return [...frames];
  const rng = stream(seed, 2);
  const rho = spec.rho ?? 0;
  const innov = spec.sigma * Math.sqrt(1 - rho * rho);
  const state = new Float64Array(LANDMARK_COUNT * 2);
  let first = true;
  return frames.map((f) => {
    const lm: Landmark[] = f.lm.map((p, i) => {
      const nx = gaussian(rng);
      const ny = gaussian(rng);
      if (first || rho === 0) {
        state[2 * i] = spec.sigma * nx;
        state[2 * i + 1] = spec.sigma * ny;
      } else {
        state[2 * i] = rho * state[2 * i]! + innov * nx;
        state[2 * i + 1] = rho * state[2 * i + 1]! + innov * ny;
      }
      if (p.v <= 0) return p;
      return { ...p, x: p.x + state[2 * i]!, y: p.y + state[2 * i + 1]! };
    });
    first = false;
    return { ...f, lm };
  });
}

export const PROFILES = ['mediapipe', 'apple-vision'] as const;
export type Profile = (typeof PROFILES)[number];

/**
 * Joint profile of a source: `apple-vision` hides every MediaPipe point that
 * Apple Vision never reports (packages/core/src/appleVision.ts) and drops z,
 * and marks the frames as coming from Apple Vision.
 */
export function applyProfile(
  frames: readonly PoseFrame[],
  profile: Profile
): PoseFrame[] {
  if (profile === 'mediapipe') return [...frames];
  const missing = new Set(APPLE_VISION_MISSING);
  return frames.map((f) => ({
    ...f,
    src: 'apple-vision',
    world: undefined,
    lm: f.lm.map((p, i) =>
      missing.has(i) ? { x: 0, y: 0, v: 0 } : { x: p.x, y: p.y, v: p.v }
    ),
  }));
}

/**
 * p10 over seeds as fixed in ADR-0006 round 3: the value at least 90% of
 * the seeds reach (with 10 seeds, the second lowest).
 */
export function p10(values: readonly number[]): number {
  if (!values.length) throw new Error('p10 of nothing');
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(0.1 * s.length)]!;
}

/** "1-10", "1,3,5" or "4" → seeds. */
export function parseSeeds(text: string): number[] {
  const out: number[] = [];
  for (const part of text.split(',')) {
    const m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!m) throw new Error(`--seeds: bad "${part}"`);
    const a = Number(m[1]);
    const b = m[2] === undefined ? a : Number(m[2]);
    if (b < a) throw new Error(`--seeds: bad range "${part}"`);
    for (let s = a; s <= b; s++) out.push(s);
  }
  return out;
}

/** Subject (person) of a clip from its id, for leave-one-subject-out. */
export function subjectOf(clipId: string): string {
  const m =
    clipId.match(/-mendeley-(s\d+)-/) ??
    clipId.match(/-mmfit-(w\d+)-/) ??
    clipId.match(/-dvids-(\d+)-/) ??
    clipId.match(/-wmc-([a-z0-9]+)-/);
  if (m) {
    const src = clipId.match(/-(mendeley|mmfit|dvids|wmc)-/)![1];
    return `${src}-${m[1]}`;
  }
  return clipId;
}
