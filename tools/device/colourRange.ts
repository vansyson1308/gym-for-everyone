/**
 * Reference of the Android frame colour conversion (docs/adr/0017-frame-colour-range.md).
 * The Kotlin code (YuvToArgb.kt: YuvCoeffs, YuvMath, RangeRule) mirrors this file;
 * tools/device/__tests__/colourRange.test.ts checks that its constants are these.
 */
/* eslint-disable no-bitwise -- fixed-point pixel math, as in YuvToArgb.kt */

/** MediaFormat.KEY_COLOR_STANDARD values (and DataSpace standards mapped to them). */
export const STANDARD_BT709 = 1;
export const STANDARD_BT601_PAL = 2;
export const STANDARD_BT601_NTSC = 4;
export const STANDARD_BT2020 = 6;

export type Matrix = 'bt601' | 'bt709' | 'bt2020';

/** Kr, Kb of each matrix (ITU-R BT.601, BT.709, BT.2020). */
export const KR_KB: Readonly<Record<Matrix, [number, number]>> = {
  bt601: [0.299, 0.114],
  bt709: [0.2126, 0.0722],
  bt2020: [0.2627, 0.0593],
};

/** Matrix of a KEY_COLOR_STANDARD value; unknown or unset → BT.601 (ADR-0017). */
export function matrixOf(standard: number): Matrix {
  if (standard === STANDARD_BT709) return 'bt709';
  if (standard === STANDARD_BT2020) return 'bt2020';
  return 'bt601';
}

/** Fixed-point (×1024) coefficients of one (range, matrix). */
export type Coeffs = {
  y0: number;
  ys: number;
  rv: number;
  gu: number;
  gv: number;
  bu: number;
};

export function coeffs(full: boolean, m: Matrix): Coeffs {
  const [kr, kb] = KR_KB[m];
  const kg = 1 - kr - kb;
  const sy = full ? 1 : 255 / 219;
  const sc = full ? 1 : 255 / 224;
  const q = (x: number) => Math.round(x * 1024);
  return {
    y0: full ? 0 : 16,
    ys: q(sy),
    rv: q(2 * (1 - kr) * sc),
    gu: q(((2 * (1 - kb) * kb) / kg) * sc),
    gv: q(((2 * (1 - kr) * kr) / kg) * sc),
    bu: q(2 * (1 - kb) * sc),
  };
}

const clamp = (x: number) => (x < 0 ? 0 : x > 255 ? 255 : x);

/** One pixel, exactly as YuvMath.toArgb: [r, g, b]. */
export function pixel(
  y: number,
  u: number,
  v: number,
  k: Coeffs
): [number, number, number] {
  const c = k.ys * (y - k.y0) + 512;
  const uu = u - 128;
  const vv = v - 128;
  return [
    clamp((c + k.rv * vv) >> 10),
    clamp((c - k.gu * uu - k.gv * vv) >> 10),
    clamp((c + k.bu * uu) >> 10),
  ];
}

/** A yuv420p frame (nearest chroma) → RGBA, exactly as the app. */
export function toRgbaWith(
  y: Uint8Array,
  u: Uint8Array,
  v: Uint8Array,
  w: number,
  h: number,
  k: Coeffs
): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  const cw = w >> 1;
  let o = 0;
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const ci = (row >> 1) * cw + (col >> 1);
      const [r, g, b] = pixel(y[row * w + col]!, u[ci]!, v[ci]!, k);
      out[o++] = r;
      out[o++] = g;
      out[o++] = b;
      out[o++] = 255;
    }
  }
  return out;
}

// ---- Rule (c): frames with no declared range ----

/** Sampling step of the Y statistic, in rows and columns. */
export const RULE_STEP = 4;
/** Frames in the rule's window. */
export const RULE_WINDOW = 30;
/**
 * Thresholds on the window mean of the share of Y samples outside 16..235
 * (ADR-0017: T_lo = L_max, T_hi = 2 L_max, L_max from the dev sources
 * declared `tv`, docs/rounds/R14.md).
 */
export const RULE_T_LO = 0.00466;
export const RULE_T_HI = 0.00932;

/** Share of sampled Y values (every RULE_STEP rows and columns) outside 16..235. */
export function outShare(y: Uint8Array, w: number, h: number): number {
  let n = 0;
  let out = 0;
  for (let row = 0; row < h; row += RULE_STEP) {
    for (let col = 0; col < w; col += RULE_STEP) {
      const v = y[row * w + col]!;
      if (v < 16 || v > 235) out++;
      n++;
    }
  }
  return n ? out / n : 0;
}

/**
 * Hysteresis on the mean share of the last RULE_WINDOW frames. Starts
 * limited (MediaFormat: limited is "the default for video content").
 */
export class RangeRule {
  private readonly window: number[] = [];
  private sum = 0;
  full = false;

  constructor(
    readonly tLo: number = RULE_T_LO,
    readonly tHi: number = RULE_T_HI
  ) {}

  /** Adds one frame's share; returns whether the frame is read as full range. */
  observe(share: number): boolean {
    this.window.push(share);
    this.sum += share;
    if (this.window.length > RULE_WINDOW) this.sum -= this.window.shift()!;
    // A rule without thresholds (a source group missing) stays limited.
    if (this.tHi <= 0) return (this.full = false);
    const m = this.sum / this.window.length;
    if (!this.full && m >= this.tHi) this.full = true;
    else if (this.full && m <= this.tLo) this.full = false;
    return this.full;
  }
}

/** MediaFormat KEY_COLOR_RANGE: 1 full, 2 limited, anything else undeclared. */
export const RANGE_FULL = 1;
export const RANGE_LIMITED = 2;

/** Range of one frame: declared, else the rule. */
export function frameIsFull(
  declaredRange: number,
  rule: RangeRule,
  share: () => number
): boolean {
  if (declaredRange === RANGE_FULL) return true;
  if (declaredRange === RANGE_LIMITED) return false;
  return rule.observe(share());
}
