/**
 * Per-rep knee measurements for single-leg knee exercises (ADR-0025).
 *
 * Design after athletics-tracking D-053 (MIT, docs/KNEE_EXERCISE.md),
 * reimplemented here:
 * - front view: frontal plane projection angle (FPPA) of each knee, single-leg
 *   tasks only, dropped while the projected thigh is shorter than half its
 *   reference length (thigh pointing at the camera);
 * - side view: knee flexion (0° = straight leg);
 * - both: trunk lean at the bottom of the rep.
 * Reps are the engine's REP_DONE intervals; nothing here counts reps. Values
 * are descriptive: no risk label, no target, no "correct depth". Changes
 * smaller than KNEE_MDC_DEG between sessions are within measurement error.
 */
import type { CameraView, KneeReportDef } from './exercise';
import type { Landmark } from './pose';
import { LM } from './pose';

/** Minimal detectable change of 2D FPPA, degrees (Mansfield 2022). */
export const KNEE_MDC_DEG = 9.2;
/** FPPA only while the projected thigh is at least this share of its reference. */
export const FPPA_THIGH_GATE = 0.5;
/** Reference thigh length: this quantile of the set's projected thigh lengths. */
export const THIGH_REF_QUANTILE = 0.9;
/**
 * Coordinates are averaged over ±this many ms (160 ms window: first zero of
 * the response at 6.25 Hz, like the 6 Hz low-pass used for slow strength
 * exercises; symmetric, so no phase lag).
 */
export const KNEE_SMOOTH_HALF_MS = 80;
/** Joints below this visibility are treated as missing. */
export const KNEE_MIN_VISIBILITY = 0.3;

type P = { x: number; y: number };

/** A frame as the analysis needs it (PoseFrame satisfies it). */
export type KneeFrameInput = {
  t: number;
  lm: readonly Landmark[];
  width: number;
  height: number;
};

/** A counted rep (RepRecord satisfies it). */
export type KneeRepInput = { index: number; startT: number; endT: number };

const RAD = 180 / Math.PI;

function interiorAngle(a: P, b: P, c: P): number {
  const ux = a.x - b.x;
  const uy = a.y - b.y;
  const vx = c.x - b.x;
  const vy = c.y - b.y;
  const n = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (!(n > 0)) return Number.NaN;
  const cos = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / n));
  return Math.acos(cos) * RAD;
}

/** Knee flexion in degrees: 180 − hip–knee–ankle angle (0 = straight leg). */
export function kneeFlexionDeg(hip: P, knee: P, ankle: P): number {
  return 180 - interiorAngle(hip, knee, ankle);
}

/**
 * Frontal plane projection angle in degrees: 180 − hip–knee–ankle angle,
 * positive when the knee lies on the same side of the hip→ankle line as the
 * other hip (knee towards the midline, dynamic valgus), negative on the far
 * side. Independent of mirroring: the side is taken relative to the other
 * hip, not to the image x axis.
 */
export function fppaDeg(hip: P, knee: P, ankle: P, otherHip: P): number {
  const mag = kneeFlexionDeg(hip, knee, ankle);
  if (Number.isNaN(mag)) return Number.NaN;
  const dx = ankle.x - hip.x;
  const dy = ankle.y - hip.y;
  const side = (p: P) => Math.sign(dx * (p.y - hip.y) - dy * (p.x - hip.x));
  const ref = side(otherHip);
  if (ref === 0) return Number.NaN; // other hip on the line: side unknown
  return mag * side(knee) * ref; // knee on the line: mag is 0
}

/** Angle of the mid-hip → mid-shoulder line from vertical, degrees (≥ 0). */
export function trunkLeanDeg(midHip: P, midShoulder: P): number {
  const dx = Math.abs(midShoulder.x - midHip.x);
  const dy = midHip.y - midShoulder.y;
  if (dx === 0 && dy === 0) return Number.NaN;
  return Math.atan2(dx, dy) * RAD;
}

const JOINTS = {
  lHip: LM.LEFT_HIP,
  rHip: LM.RIGHT_HIP,
  lKnee: LM.LEFT_KNEE,
  rKnee: LM.RIGHT_KNEE,
  lAnkle: LM.LEFT_ANKLE,
  rAnkle: LM.RIGHT_ANKLE,
  lShoulder: LM.LEFT_SHOULDER,
  rShoulder: LM.RIGHT_SHOULDER,
} as const;
type JointKey = keyof typeof JOINTS;
const KEYS = Object.keys(JOINTS) as JointKey[];

type Track = { t: number[]; x: Float64Array; y: Float64Array };

/** Aspect-correct coordinates of the joints, NaN when not visible. */
function tracks(
  frames: readonly KneeFrameInput[],
  minVis: number
): Record<JointKey, Track> {
  const t = frames.map((f) => f.t);
  const out = {} as Record<JointKey, Track>;
  for (const k of KEYS) {
    const x = new Float64Array(frames.length);
    const y = new Float64Array(frames.length);
    frames.forEach((f, i) => {
      const p = f.lm[JOINTS[k]];
      const aspect = f.height > 0 ? f.width / f.height : 1;
      const ok = p && p.v >= minVis && Number.isFinite(p.x + p.y);
      x[i] = ok ? p.x * aspect : Number.NaN;
      y[i] = ok ? p.y : Number.NaN;
    });
    out[k] = { t, x, y };
  }
  return out;
}

/** Centered moving average over ±halfMs of the finite samples. */
export function smoothSeries(
  t: readonly number[],
  v: ArrayLike<number>,
  halfMs: number
): Float64Array {
  const n = t.length;
  const out = new Float64Array(n);
  let lo = 0;
  let hi = 0;
  let sum = 0;
  let cnt = 0;
  for (let i = 0; i < n; i++) {
    while (hi < n && t[hi]! <= t[i]! + halfMs) {
      const x = v[hi]!;
      if (Number.isFinite(x)) {
        sum += x;
        cnt++;
      }
      hi++;
    }
    while (t[lo]! < t[i]! - halfMs) {
      const x = v[lo]!;
      if (Number.isFinite(x)) {
        sum -= x;
        cnt--;
      }
      lo++;
    }
    out[i] = Number.isFinite(v[i]!) && cnt > 0 ? sum / cnt : Number.NaN;
  }
  return out;
}

function quantile(xs: readonly number[], q: number): number {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (s.length === 0) return Number.NaN;
  const pos = (s.length - 1) * q;
  const i = Math.floor(pos);
  const f = pos - i;
  return i + 1 < s.length ? s[i]! * (1 - f) + s[i + 1]! * f : s[i]!;
}

/** Per-frame knee series of a set (smoothed coordinates). */
export type KneeSeries = {
  t: number[];
  /** Mid-hip image y (aspect units, grows downwards). */
  hipY: Float64Array;
  fppaLeft: Float64Array;
  fppaRight: Float64Array;
  flexLeft: Float64Array;
  flexRight: Float64Array;
  trunkLean: Float64Array;
};

export function kneeSeries(
  frames: readonly KneeFrameInput[],
  opts: { fppa: boolean; minVisibility?: number; smoothHalfMs?: number }
): KneeSeries {
  const tr = tracks(frames, opts.minVisibility ?? KNEE_MIN_VISIBILITY);
  const half = opts.smoothHalfMs ?? KNEE_SMOOTH_HALF_MS;
  const t = frames.map((f) => f.t);
  const s = {} as Record<JointKey, { x: Float64Array; y: Float64Array }>;
  for (const k of KEYS) {
    s[k] = {
      x: smoothSeries(t, tr[k].x, half),
      y: smoothSeries(t, tr[k].y, half),
    };
  }
  const n = frames.length;
  const pt = (k: JointKey, i: number): P => ({ x: s[k].x[i]!, y: s[k].y[i]! });
  const hipY = new Float64Array(n);
  const fppaLeft = new Float64Array(n).fill(Number.NaN);
  const fppaRight = new Float64Array(n).fill(Number.NaN);
  const flexLeft = new Float64Array(n);
  const flexRight = new Float64Array(n);
  const trunkLean = new Float64Array(n);
  const thighL: number[] = [];
  const thighR: number[] = [];
  for (let i = 0; i < n; i++) {
    const lh = pt('lHip', i);
    const rh = pt('rHip', i);
    const lk = pt('lKnee', i);
    const rk = pt('rKnee', i);
    hipY[i] = (lh.y + rh.y) / 2;
    flexLeft[i] = kneeFlexionDeg(lh, lk, pt('lAnkle', i));
    flexRight[i] = kneeFlexionDeg(rh, rk, pt('rAnkle', i));
    thighL.push(Math.hypot(lk.x - lh.x, lk.y - lh.y));
    thighR.push(Math.hypot(rk.x - rh.x, rk.y - rh.y));
    const ls = pt('lShoulder', i);
    const rs = pt('rShoulder', i);
    trunkLean[i] = trunkLeanDeg(
      { x: (lh.x + rh.x) / 2, y: hipY[i]! },
      { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 }
    );
  }
  if (opts.fppa) {
    const refL = quantile(thighL, THIGH_REF_QUANTILE);
    const refR = quantile(thighR, THIGH_REF_QUANTILE);
    for (let i = 0; i < n; i++) {
      if (thighL[i]! >= FPPA_THIGH_GATE * refL) {
        fppaLeft[i] = fppaDeg(
          pt('lHip', i),
          pt('lKnee', i),
          pt('lAnkle', i),
          pt('rHip', i)
        );
      }
      if (thighR[i]! >= FPPA_THIGH_GATE * refR) {
        fppaRight[i] = fppaDeg(
          pt('rHip', i),
          pt('rKnee', i),
          pt('rAnkle', i),
          pt('lHip', i)
        );
      }
    }
  }
  return { t, hipY, fppaLeft, fppaRight, flexLeft, flexRight, trunkLean };
}

/** Why a value is not reported. */
export type KneeNullReason =
  | 'sideView' // FPPA needs a front view
  | 'frontView' // knee flexion needs a side view
  | 'bilateral' // FPPA is only for single-leg tasks
  | 'notVisible'; // no usable frame in the rep

export type KneeRep = {
  index: number;
  startT: number;
  endT: number;
  /** Frame with the lowest mid-hip (deepest point). */
  bottomT: number | null;
  fppaLeft: number | null;
  fppaRight: number | null;
  /** |fppaLeft − fppaRight|. */
  fppaDiff: number | null;
  flexLeft: number | null;
  flexRight: number | null;
  /** Knee flexion of the near leg (side view). */
  flexNear: number | null;
  trunkLeanBottom: number | null;
};

export type KneeStat = {
  mean: number;
  min: number;
  max: number;
  n: number;
};

export type KneeMetric =
  | 'fppaLeft'
  | 'fppaRight'
  | 'fppaDiff'
  | 'flexNear'
  | 'trunkLeanBottom';

export const KNEE_METRICS: readonly KneeMetric[] = [
  'fppaLeft',
  'fppaRight',
  'fppaDiff',
  'flexNear',
  'trunkLeanBottom',
];

export type KneeSetReport = {
  view: CameraView;
  /** FPPA is defined for this set (single-leg task, front view). */
  fppa: boolean;
  /** Knee flexion is defined for this set (side view). */
  flexion: boolean;
  /** Leg closer to the camera (side view), by knee visibility. */
  nearSide: 'left' | 'right' | null;
  reps: KneeRep[];
  summary: Record<KneeMetric, KneeStat | null>;
  /** Why a metric is null for the whole set (view or task). */
  nullReasons: Partial<Record<KneeMetric, KneeNullReason>>;
  mdcDeg: number;
};

const r1 = (x: number) => Math.round(x * 10) / 10;
const fin = (x: number | undefined): x is number =>
  x !== undefined && Number.isFinite(x);

/** Value of largest magnitude in [a, b] (keeps its sign); null if none. */
function peakSigned(v: Float64Array, a: number, b: number): number | null {
  let best: number | null = null;
  for (let i = a; i <= b; i++) {
    const x = v[i];
    if (fin(x) && (best === null || Math.abs(x) > Math.abs(best))) best = x;
  }
  return best === null ? null : r1(best);
}

function peakMax(v: Float64Array, a: number, b: number): number | null {
  let best: number | null = null;
  for (let i = a; i <= b; i++) {
    const x = v[i];
    if (fin(x) && (best === null || x > best)) best = x;
  }
  return best === null ? null : r1(best);
}

export function kneeStat(
  values: ReadonlyArray<number | null>
): KneeStat | null {
  const xs = values.filter((x): x is number => x !== null);
  if (xs.length === 0) return null;
  return {
    mean: r1(xs.reduce((s, x) => s + x, 0) / xs.length),
    min: r1(Math.min(...xs)),
    max: r1(Math.max(...xs)),
    n: xs.length,
  };
}

/**
 * Knee report of one set: per-rep FPPA (front view, single-leg tasks),
 * knee flexion (side view) and trunk lean at the bottom, for the reps the
 * engine counted.
 */
export function analyzeKneeSet(o: {
  frames: readonly KneeFrameInput[];
  reps: readonly KneeRepInput[];
  view: CameraView;
  def: KneeReportDef;
  minVisibility?: number;
}): KneeSetReport {
  const fppa = o.def.fppa && o.view === 'front';
  const flexion = o.view === 'side';
  const frames = [...o.frames].sort((a, b) => a.t - b.t);
  const s = kneeSeries(frames, {
    fppa,
    ...(o.minVisibility !== undefined
      ? { minVisibility: o.minVisibility }
      : {}),
  });
  let nearSide: 'left' | 'right' | null = null;
  if (flexion && frames.length > 0) {
    const meanVis = (i: number) =>
      frames.reduce((sum, f) => sum + (f.lm[i]?.v ?? 0), 0) / frames.length;
    nearSide =
      meanVis(LM.LEFT_KNEE) >= meanVis(LM.RIGHT_KNEE) ? 'left' : 'right';
  }
  const reps: KneeRep[] = o.reps.map((r) => {
    let a = s.t.findIndex((t) => t >= r.startT);
    let b = -1;
    for (let i = s.t.length - 1; i >= 0; i--) {
      if (s.t[i]! <= r.endT) {
        b = i;
        break;
      }
    }
    if (a < 0) a = s.t.length;
    let bottom = -1;
    for (let i = a; i <= b; i++) {
      const y = s.hipY[i];
      if (fin(y) && (bottom < 0 || y > s.hipY[bottom]!)) bottom = i;
    }
    const fl = fppa ? peakSigned(s.fppaLeft, a, b) : null;
    const fr = fppa ? peakSigned(s.fppaRight, a, b) : null;
    const xl = flexion ? peakMax(s.flexLeft, a, b) : null;
    const xr = flexion ? peakMax(s.flexRight, a, b) : null;
    const lean = bottom >= 0 ? s.trunkLean[bottom] : undefined;
    return {
      index: r.index,
      startT: r.startT,
      endT: r.endT,
      bottomT: bottom >= 0 ? s.t[bottom]! : null,
      fppaLeft: fl,
      fppaRight: fr,
      fppaDiff: fl !== null && fr !== null ? r1(Math.abs(fl - fr)) : null,
      flexLeft: xl,
      flexRight: xr,
      flexNear: nearSide === 'left' ? xl : nearSide === 'right' ? xr : null,
      trunkLeanBottom: fin(lean) ? r1(lean) : null,
    };
  });
  const nullReasons: Partial<Record<KneeMetric, KneeNullReason>> = {};
  if (!fppa) {
    const why: KneeNullReason = !o.def.fppa ? 'bilateral' : 'sideView';
    nullReasons.fppaLeft = why;
    nullReasons.fppaRight = why;
    nullReasons.fppaDiff = why;
  }
  if (!flexion) nullReasons.flexNear = 'frontView';
  const summary = Object.fromEntries(
    KNEE_METRICS.map((m) => [m, kneeStat(reps.map((r) => r[m]))])
  ) as Record<KneeMetric, KneeStat | null>;
  return {
    view: o.view,
    fppa,
    flexion,
    nearSide,
    reps,
    summary,
    nullReasons,
    mdcDeg: KNEE_MDC_DEG,
  };
}

/**
 * Collects one set's frames and counted reps (with the view the engine had
 * settled on at each rep) and builds the knee report at the end. Used by the
 * web demo's runner and by tools/fixtures/knee.ts.
 */
export class KneeRecorder {
  private readonly frames: KneeFrameInput[] = [];
  private readonly reps: KneeRepInput[] = [];
  private readonly views: CameraView[] = [];

  constructor(private readonly def: KneeReportDef) {}

  frame(f: KneeFrameInput): void {
    this.frames.push({ t: f.t, lm: f.lm, width: f.width, height: f.height });
  }

  rep(r: KneeRepInput, view: CameraView | null): void {
    this.reps.push({ index: r.index, startT: r.startT, endT: r.endT });
    if (view) this.views.push(view);
  }

  /** The view most reps were counted in (ties: front), else `fallback`. */
  view(fallback: CameraView | null): CameraView | null {
    const front = this.views.filter((v) => v === 'front').length;
    const side = this.views.length - front;
    if (front + side === 0) return fallback;
    return front >= side ? 'front' : 'side';
  }

  report(fallbackView: CameraView | null): KneeSetReport | null {
    const view = this.view(fallbackView);
    if (view === null) return null;
    return analyzeKneeSet({
      frames: this.frames,
      reps: this.reps,
      view,
      def: this.def,
    });
  }
}
