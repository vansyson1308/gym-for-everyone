/**
 * Per-frame image statistics at the pose detector's input (R13 part E b,
 * report only). Integer sums and counts, no pixels: the measurement page
 * (src/measure.ts), the Android replay (FrameStats.kt, same formulas) and
 * the ffmpeg reference decode (tools/device/frameStats.ts) all write this
 * shape, so the three can be compared exactly.
 *
 * Luma of an RGB pixel: BT.601 weights in 8-bit fixed point,
 * (77 R + 150 G + 29 B + 128) >> 8, 0–255.
 */
/* eslint-disable no-bitwise -- fixed-point pixel math, as in FrameStats.kt */

/** Statistics of an RGB(A) image. */
export type RgbStats = {
  /** Pixels. */
  n: number;
  /** Sums of luma, R, G, B over the pixels. */
  sum: [number, number, number, number];
  /** Luma histogram, 16 bins of 16 levels. */
  hist: number[];
  /** Pixels with luma 0. */
  black: number;
  /** Luma at 5%, 50%, 95% of the pixels. */
  pct: [number, number, number];
};

/** Statistics of one 8-bit plane (a decoder's Y plane). */
export type PlaneStats = {
  n: number;
  sum: number;
  hist: number[];
  /** Samples under 16 (black in limited range). */
  u16: number;
  pct: [number, number, number];
};

export const lumaOf = (r: number, g: number, b: number): number =>
  (77 * r + 150 * g + 29 * b + 128) >> 8;

/** Level at quantile q of a 256-level histogram of n samples. */
export function levelAt(h256: ArrayLike<number>, n: number, q: number): number {
  const target = Math.ceil(q * n);
  let acc = 0;
  for (let l = 0; l < 256; l++) {
    acc += h256[l]!;
    if (acc >= target && acc > 0) return l;
  }
  return 255;
}

function bins16(h256: ArrayLike<number>): number[] {
  const out = new Array<number>(16).fill(0);
  for (let l = 0; l < 256; l++) out[l >> 4]! += h256[l]!;
  return out;
}

const PCT = [0.05, 0.5, 0.95] as const;

/** Stats of RGBA bytes (canvas ImageData order), alpha ignored. */
export function rgbaStats(data: ArrayLike<number>): RgbStats {
  const h = new Uint32Array(256);
  let sl = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  const n = Math.floor(data.length / 4);
  for (let i = 0; i < n * 4; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const l = lumaOf(r, g, b);
    h[l]!++;
    sl += l;
    sr += r;
    sg += g;
    sb += b;
  }
  return {
    n,
    sum: [sl, sr, sg, sb],
    hist: bins16(h),
    black: h[0]!,
    pct: PCT.map((q) => levelAt(h, n, q)) as [number, number, number],
  };
}

/** Stats of a w×h region of an 8-bit plane with the given row stride. */
export function planeStats(
  plane: ArrayLike<number>,
  w: number,
  h: number,
  rowStride = w
): PlaneStats {
  const hist = new Uint32Array(256);
  let sum = 0;
  for (let row = 0; row < h; row++) {
    const base = row * rowStride;
    for (let col = 0; col < w; col++) {
      const v = plane[base + col]!;
      hist[v]!++;
      sum += v;
    }
  }
  const n = w * h;
  let u16 = 0;
  for (let l = 0; l < 16; l++) u16 += hist[l]!;
  return {
    n,
    sum,
    hist: bins16(hist),
    u16,
    pct: PCT.map((q) => levelAt(hist, n, q)) as [number, number, number],
  };
}
