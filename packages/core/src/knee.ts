/**
 * Per-rep knee measurements for single-leg knee exercises (ADR-0025).
 *
 * Design after athletics-tracking D-053 (MIT, docs/KNEE_EXERCISE.md),
 * reimplemented here, with the R16 second-pass rules of ADR-0025:
 * - values of the stance (weight-bearing) leg only, the leg whose ankle moves
 *   least during the rep (stance.ts); the free leg is not reported;
 * - step-down (`stance: 'higherAnkle'`, R16 third pass): in each frame the
 *   stance leg is the chain of the higher ankle and the higher knee, with
 *   the hip paired to that knee by the smallest total distance, so swapped
 *   left/right labels do not matter; the chain is smoothed after it is
 *   picked;
 * - front view: frontal plane projection angle (FPPA), single-leg tasks only,
 *   only when the camera is square to the body (hip depth difference of the
 *   standing frames, FRONTAL_MAX_YAW_DEG) and the rep stays at a moderate
 *   depth (projected stance thigh ≥ FPPA_DEPTH_THIGH_MIN of its reference);
 *   frames whose projected thigh is shorter than half its reference are
 *   dropped;
 * - side view: knee flexion (0° = straight leg);
 * - both: trunk lean at the bottom of the rep.
 * Reps are the engine's REP_DONE intervals; nothing here counts reps. Values
 * are descriptive: no risk label, no target, no "correct depth". Changes
 * smaller than KNEE_MDC_DEG between sessions are within measurement error.
 */
import type { CameraView, KneeReportDef, KneeStanceRule } from './exercise';
import type { Side } from './joints';
import type { Landmark } from './pose';
import { LM } from './pose';
import { repStance, STANCE_MARGIN } from './stance';

/** Minimal detectable change of 2D FPPA, degrees (Mansfield 2022). */
export const KNEE_MDC_DEG = 9.2;
/** FPPA only while the projected thigh is at least this share of its reference. */
export const FPPA_THIGH_GATE = 0.5;
/**
 * A rep's FPPA is withheld when the projected stance thigh gets shorter than
 * this share of its reference (thigh ≈ 37° from vertical, knee flexion about
 * 50–60°: the moderate depth of published FPPA protocols).
 */
export const FPPA_DEPTH_THIGH_MIN = 0.8;
/**
 * Largest camera yaw (degrees) for FPPA: at the depth limit above, a yaw θ
 * leaks sagittal knee bend into the frontal angle by about
 * atan(tan 37° · sin θ) + atan(tan 20° · sin θ), 8.9° at 8°, under the MDC.
 */
export const FRONTAL_MAX_YAW_DEG = 8;
/** Standing frames needed to estimate the camera yaw. */
export const FRONTAL_MIN_REF_FRAMES = 5;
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
  /** Ankle image y (aspect units), NaN when not seen. */
  ankleLeftY: Float64Array;
  ankleRightY: Float64Array;
  /** Projected thigh length (hip → knee) and its reference (quantile). */
  thighLeft: Float64Array;
  thighRight: Float64Array;
  thighRefLeft: number;
  thighRefRight: number;
  /** Leg length: quantile of hip → ankle, larger side. */
  legLength: number;
  /**
   * Stance chain picked by position in each frame (`higherAnkle` rule only,
   * NaN otherwise or when a joint of the six is missing): knee flexion, FPPA
   * (thigh gate applied), projected thigh and its reference.
   */
  chainFlex: Float64Array;
  chainFppa: Float64Array;
  chainThigh: Float64Array;
  chainThighRef: number;
};

const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Pairs two points (a1, a2) with two others (b1, b2) by the smaller total
 * distance: true when a1–b1 / a2–b2, false when a1–b2 / a2–b1.
 */
export function pairStraight(a1: P, a2: P, b1: P, b2: P): boolean {
  return dist(a1, b1) + dist(a2, b2) <= dist(a1, b2) + dist(a2, b1);
}

/** Hip, knee, ankle of the stance chain and the other hip. */
export type StanceChain = { hip: P; knee: P; ankle: P; otherHip: P };

/**
 * Stance chain of one frame by position (ADR-0025 third pass, 3a): the
 * higher ankle (smaller y), the higher knee (the free leg hangs straight from
 * the hip, so its knee is as low as it gets; the stance thigh bends), and the
 * hip paired with that knee by the smallest total distance. Null when any of
 * the six joints is missing (non-finite).
 */
export function higherAnkleChain(j: {
  lHip: P;
  rHip: P;
  lKnee: P;
  rKnee: P;
  lAnkle: P;
  rAnkle: P;
}): StanceChain | null {
  const all = [j.lHip, j.rHip, j.lKnee, j.rKnee, j.lAnkle, j.rAnkle];
  if (!all.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) {
    return null;
  }
  const ankle = j.lAnkle.y <= j.rAnkle.y ? j.lAnkle : j.rAnkle;
  const knee = j.lKnee.y <= j.rKnee.y ? j.lKnee : j.rKnee;
  const otherKnee = knee === j.lKnee ? j.rKnee : j.lKnee;
  const straight = pairStraight(knee, otherKnee, j.lHip, j.rHip);
  return {
    hip: straight ? j.lHip : j.rHip,
    knee,
    ankle,
    otherHip: straight ? j.rHip : j.lHip,
  };
}

export function kneeSeries(
  frames: readonly KneeFrameInput[],
  opts: {
    fppa: boolean;
    minVisibility?: number;
    smoothHalfMs?: number;
    stance?: KneeStanceRule;
  }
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
  const legL: number[] = [];
  const legR: number[] = [];
  const ankleLeftY = new Float64Array(n);
  const ankleRightY = new Float64Array(n);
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
    const la = pt('lAnkle', i);
    const ra = pt('rAnkle', i);
    ankleLeftY[i] = la.y;
    ankleRightY[i] = ra.y;
    legL.push(Math.hypot(la.x - lh.x, la.y - lh.y));
    legR.push(Math.hypot(ra.x - rh.x, ra.y - rh.y));
    const ls = pt('lShoulder', i);
    const rs = pt('rShoulder', i);
    trunkLean[i] = trunkLeanDeg(
      { x: (lh.x + rh.x) / 2, y: hipY[i]! },
      { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 }
    );
  }
  const refL = quantile(thighL, THIGH_REF_QUANTILE);
  const refR = quantile(thighR, THIGH_REF_QUANTILE);
  if (opts.fppa) {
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
  const legLength = Math.max(
    quantile(legL, THIGH_REF_QUANTILE),
    quantile(legR, THIGH_REF_QUANTILE)
  );
  const chain = chainSeries(tr, t, half, n, opts.fppa, opts.stance);
  return {
    t,
    hipY,
    fppaLeft,
    fppaRight,
    flexLeft,
    flexRight,
    trunkLean,
    ankleLeftY,
    ankleRightY,
    thighLeft: Float64Array.from(thighL),
    thighRight: Float64Array.from(thighR),
    thighRefLeft: refL,
    thighRefRight: refR,
    legLength,
    ...chain,
  };
}

type ChainPart = 'hip' | 'knee' | 'ankle' | 'otherHip';
const CHAIN_PARTS: readonly ChainPart[] = ['hip', 'knee', 'ankle', 'otherHip'];

/**
 * Stance chain series of the `higherAnkle` rule: picked frame by frame from
 * the raw joints, then smoothed (picking after smoothing by label would blend
 * the two legs when the labels swap).
 */
function chainSeries(
  tr: Record<JointKey, Track>,
  t: number[],
  half: number,
  n: number,
  fppa: boolean,
  rule: KneeStanceRule | undefined
): Pick<
  KneeSeries,
  'chainFlex' | 'chainFppa' | 'chainThigh' | 'chainThighRef'
> {
  const chainFlex = new Float64Array(n).fill(Number.NaN);
  const chainFppa = new Float64Array(n).fill(Number.NaN);
  const chainThigh = new Float64Array(n).fill(Number.NaN);
  if (rule !== 'higherAnkle') {
    return { chainFlex, chainFppa, chainThigh, chainThighRef: Number.NaN };
  }
  const raw = {} as Record<ChainPart, { x: Float64Array; y: Float64Array }>;
  for (const k of CHAIN_PARTS) {
    raw[k] = {
      x: new Float64Array(n).fill(Number.NaN),
      y: new Float64Array(n).fill(Number.NaN),
    };
  }
  const at = (k: JointKey, i: number): P => ({
    x: tr[k].x[i]!,
    y: tr[k].y[i]!,
  });
  for (let i = 0; i < n; i++) {
    const c = higherAnkleChain({
      lHip: at('lHip', i),
      rHip: at('rHip', i),
      lKnee: at('lKnee', i),
      rKnee: at('rKnee', i),
      lAnkle: at('lAnkle', i),
      rAnkle: at('rAnkle', i),
    });
    if (!c) continue;
    for (const k of CHAIN_PARTS) {
      raw[k].x[i] = c[k].x;
      raw[k].y[i] = c[k].y;
    }
  }
  const sm = {} as Record<ChainPart, { x: Float64Array; y: Float64Array }>;
  for (const k of CHAIN_PARTS) {
    sm[k] = {
      x: smoothSeries(t, raw[k].x, half),
      y: smoothSeries(t, raw[k].y, half),
    };
  }
  const pt = (k: ChainPart, i: number): P => ({
    x: sm[k].x[i]!,
    y: sm[k].y[i]!,
  });
  const thighs: number[] = [];
  for (let i = 0; i < n; i++) {
    const hip = pt('hip', i);
    const knee = pt('knee', i);
    chainThigh[i] = dist(hip, knee);
    thighs.push(chainThigh[i]!);
    chainFlex[i] = kneeFlexionDeg(hip, knee, pt('ankle', i));
  }
  const chainThighRef = quantile(thighs, THIGH_REF_QUANTILE);
  if (fppa) {
    for (let i = 0; i < n; i++) {
      if (chainThigh[i]! >= FPPA_THIGH_GATE * chainThighRef) {
        chainFppa[i] = fppaDeg(
          pt('hip', i),
          pt('knee', i),
          pt('ankle', i),
          pt('otherHip', i)
        );
      }
    }
  }
  return { chainFlex, chainFppa, chainThigh, chainThighRef };
}

/** Why a value is not reported for the whole set. */
export type KneeNullReason =
  | 'sideView' // FPPA needs a front view
  | 'frontView' // knee flexion needs a side view
  | 'bilateral' // FPPA is only for single-leg tasks
  | 'frontalFail' // camera not square to the body (yaw above the limit)
  | 'frontalUnknown'; // yaw could not be estimated (no depth, few frames)

/** Why a value is not reported for one rep. */
export type KneeRepReason =
  | KneeNullReason
  | 'noStance' // stance leg not told apart
  | 'depth' // rep deeper than FPPA can be read (thigh towards the camera)
  | 'notVisible'; // no usable frame in the rep

export type KneeRep = {
  index: number;
  startT: number;
  endT: number;
  /** Frame with the lowest mid-hip (deepest point). */
  bottomT: number | null;
  /**
   * Stance (weight-bearing) leg of the rep, by the detector's labels (null:
   * not told apart, or the `higherAnkle` rule, which picks it by position).
   */
  stance: Side | null;
  /** FPPA of the stance leg (largest magnitude, sign kept). */
  fppa: number | null;
  fppaWithheld: KneeRepReason | null;
  /** Smallest projected stance thigh / its reference in the rep. */
  thighMinRatio: number | null;
  /** Largest knee flexion of the stance leg (side view). */
  flex: number | null;
  flexWithheld: KneeRepReason | null;
  trunkLeanBottom: number | null;
};

export type KneeStat = {
  mean: number;
  min: number;
  max: number;
  n: number;
};

export const KNEE_METRICS = ['fppa', 'flex', 'trunkLeanBottom'] as const;

export type KneeMetric = (typeof KNEE_METRICS)[number];

/** Camera squareness check of a front-view set (FPPA only). */
export type FrontalCheck = {
  /** Estimated yaw of the pelvis to the camera, degrees; null if unknown. */
  yawDeg: number | null;
  /** Standing frames used for the estimate. */
  refFrames: number;
  /** true: square enough; false: not; null: could not tell. */
  ok: boolean | null;
};

export type KneeSetReport = {
  view: CameraView;
  /** How the stance leg was found (ADR-0025). */
  stanceRule: KneeStanceRule;
  /** FPPA is defined for this set (single-leg task, front view). */
  fppa: boolean;
  /** Knee flexion is defined for this set (side view). */
  flexion: boolean;
  /** Squareness check (front view, FPPA), null when FPPA is not defined. */
  frontal: FrontalCheck | null;
  reps: KneeRep[];
  summary: Record<KneeMetric, KneeStat | null>;
  /** Why a metric is null for the whole set (view, task or camera). */
  nullReasons: Partial<Record<KneeMetric, KneeNullReason>>;
  mdcDeg: number;
};

const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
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

function minRatio(v: Float64Array, ref: number, a: number, b: number) {
  if (!(ref > 0)) return null;
  let best: number | null = null;
  for (let i = a; i <= b; i++) {
    const x = v[i];
    if (fin(x) && (best === null || x < best)) best = x;
  }
  return best === null ? null : best / ref;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * Yaw of the pelvis to the camera from the hips' depth difference (MediaPipe
 * z is on the scale of x, both in image-width units) over the standing
 * frames: frames outside every counted rep with both hips seen and z given.
 */
export function frontalCheck(
  frames: readonly KneeFrameInput[],
  reps: readonly KneeRepInput[],
  o: { minVisibility?: number; maxYawDeg?: number; minFrames?: number } = {}
): FrontalCheck {
  const minVis = o.minVisibility ?? KNEE_MIN_VISIBILITY;
  const dx: number[] = [];
  const dz: number[] = [];
  for (const f of frames) {
    if (reps.some((r) => f.t >= r.startT && f.t <= r.endT)) continue;
    const l = f.lm[LM.LEFT_HIP];
    const r = f.lm[LM.RIGHT_HIP];
    if (!l || !r || l.v < minVis || r.v < minVis) continue;
    if (!fin(l.z) || !fin(r.z) || !fin(l.x) || !fin(r.x)) continue;
    dx.push(l.x - r.x);
    dz.push(l.z - r.z);
  }
  const refFrames = dx.length;
  if (refFrames < (o.minFrames ?? FRONTAL_MIN_REF_FRAMES)) {
    return { yawDeg: null, refFrames, ok: null };
  }
  const yaw = Math.atan2(Math.abs(median(dz)), Math.abs(median(dx))) * RAD;
  return {
    yawDeg: r1(yaw),
    refFrames,
    ok: yaw <= (o.maxYawDeg ?? FRONTAL_MAX_YAW_DEG),
  };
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
 * Knee report of one set: per counted rep, the stance leg, its FPPA (front
 * view, single-leg tasks, square camera, moderate depth) or knee flexion
 * (side view), and the trunk lean at the bottom.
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
  const minVis = o.minVisibility ?? KNEE_MIN_VISIBILITY;
  const rule: KneeStanceRule = o.def.stance ?? 'stillest';
  const byChain = rule === 'higherAnkle';
  const s = kneeSeries(frames, { fppa, minVisibility: minVis, stance: rule });
  const frontal = fppa
    ? frontalCheck(frames, o.reps, { minVisibility: minVis })
    : null;
  const setFppaReason: KneeNullReason | null = !o.def.fppa
    ? 'bilateral'
    : o.view !== 'front'
      ? 'sideView'
      : frontal?.ok === false
        ? 'frontalFail'
        : frontal?.ok === null
          ? 'frontalUnknown'
          : null;
  const margin = STANCE_MARGIN * s.legLength;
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
    const stance =
      !byChain && Number.isFinite(margin) && margin > 0
        ? repStance(s.ankleLeftY, s.ankleRightY, a, b, margin)
        : null;
    const found = byChain || stance !== null;
    const thighMin = byChain
      ? minRatio(s.chainThigh, s.chainThighRef, a, b)
      : stance === null
        ? null
        : stance === 'left'
          ? minRatio(s.thighLeft, s.thighRefLeft, a, b)
          : minRatio(s.thighRight, s.thighRefRight, a, b);
    const fppaSeries = byChain
      ? s.chainFppa
      : stance === 'left'
        ? s.fppaLeft
        : s.fppaRight;
    const flexSeries = byChain
      ? s.chainFlex
      : stance === 'left'
        ? s.flexLeft
        : s.flexRight;
    let fppaV: number | null = null;
    let fppaWhy: KneeRepReason | null = setFppaReason;
    if (fppaWhy === null) {
      if (!found) fppaWhy = 'noStance';
      else if (thighMin !== null && thighMin < FPPA_DEPTH_THIGH_MIN) {
        fppaWhy = 'depth';
      } else {
        fppaV = peakSigned(fppaSeries, a, b);
        if (fppaV === null) fppaWhy = 'notVisible';
      }
    }
    let flexV: number | null = null;
    let flexWhy: KneeRepReason | null = flexion ? null : 'frontView';
    if (flexWhy === null) {
      if (!found) flexWhy = 'noStance';
      else {
        flexV = peakMax(flexSeries, a, b);
        if (flexV === null) flexWhy = 'notVisible';
      }
    }
    const lean = bottom >= 0 ? s.trunkLean[bottom] : undefined;
    return {
      index: r.index,
      startT: r.startT,
      endT: r.endT,
      bottomT: bottom >= 0 ? s.t[bottom]! : null,
      stance,
      fppa: fppaV,
      fppaWithheld: fppaWhy,
      thighMinRatio: thighMin === null ? null : r3(thighMin),
      flex: flexV,
      flexWithheld: flexWhy,
      trunkLeanBottom: fin(lean) ? r1(lean) : null,
    };
  });
  const nullReasons: Partial<Record<KneeMetric, KneeNullReason>> = {};
  if (setFppaReason) nullReasons.fppa = setFppaReason;
  if (!flexion) nullReasons.flex = 'frontView';
  const summary = Object.fromEntries(
    KNEE_METRICS.map((m) => [m, kneeStat(reps.map((r) => r[m]))])
  ) as Record<KneeMetric, KneeStat | null>;
  return {
    view: o.view,
    stanceRule: rule,
    fppa,
    flexion,
    frontal,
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
