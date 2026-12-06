/**
 * Synthetic pose generator for tests and synthetic fixtures. Builds a stick
 * figure from segment angles (side view) or explicit positions (front view),
 * then renders 33 MediaPipe landmarks with optional Gaussian noise.
 * Synthetic data checks the engine logic; it does not measure real accuracy.
 */
import { LANDMARK_COUNT, LM, type Landmark, type PoseFrame } from './pose';

export type Vec = { x: number; y: number };

const DEG = Math.PI / 180;

/** Unit vector for an angle measured from "up" (0 = up, +90 = +x). */
export function dirFromUp(deg: number): Vec {
  return { x: Math.sin(deg * DEG), y: -Math.cos(deg * DEG) };
}

const add = (a: Vec, b: Vec, k = 1): Vec => ({
  x: a.x + b.x * k,
  y: a.y + b.y * k,
});

/** Segment lengths as a fraction of image height (adult ~1.7 m in ~0.8). */
export const SEGMENTS = {
  shin: 0.2,
  thigh: 0.21,
  torso: 0.25,
  neck: 0.08,
  upperArm: 0.14,
  forearm: 0.13,
  foot: 0.06,
};

export type SideBodySpec = {
  /** Ankle position in aspect-correct units (x scaled like y). */
  ankle: Vec;
  /** +1 = person faces towards +x. */
  facing: 1 | -1;
  /** Segment directions in degrees from up; positive = towards facing. */
  shin: number;
  thigh: number;
  torso: number;
  neck?: number;
  upperArm?: number;
  forearm?: number;
  /** If set, the elbow is solved so the wrist lands here (elbow bends back). */
  wristTarget?: Vec;
  /** Foot direction from ankle (default flat, pointing forward). */
  foot?: number;
  scale?: number;
};

export type BodyPoints = Partial<Record<keyof typeof LM, Vec>>;

function solveElbow(
  shoulder: Vec,
  wrist: Vec,
  lu: number,
  lf: number,
  bendSign: number
): Vec {
  const dx = wrist.x - shoulder.x;
  const dy = wrist.y - shoulder.y;
  const d = Math.min(Math.hypot(dx, dy), lu + lf - 1e-6);
  const a = (lu * lu - lf * lf + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, lu * lu - a * a));
  const ux = dx / Math.hypot(dx, dy);
  const uy = dy / Math.hypot(dx, dy);
  const base = { x: shoulder.x + ux * a, y: shoulder.y + uy * a };
  // Perpendicular, pick the side given by bendSign (along x).
  let px = -uy;
  let py = ux;
  if (Math.sign(px) !== bendSign && px !== 0) {
    px = -px;
    py = -py;
  }
  return { x: base.x + px * h, y: base.y + py * h };
}

/** Near-side (left) joint positions of a side-view figure. */
export function sideBody(spec: SideBodySpec): BodyPoints {
  const s = spec.scale ?? 1;
  const f = spec.facing;
  const d = (deg: number) => {
    const v = dirFromUp(deg);
    return { x: v.x * f, y: v.y };
  };
  const ankle = spec.ankle;
  const knee = add(ankle, d(spec.shin), SEGMENTS.shin * s);
  const hip = add(knee, d(spec.thigh), SEGMENTS.thigh * s);
  const shoulder = add(hip, d(spec.torso), SEGMENTS.torso * s);
  const head = add(shoulder, d(spec.neck ?? spec.torso), SEGMENTS.neck * s);
  let elbow: Vec;
  let wrist: Vec;
  if (spec.wristTarget) {
    wrist = spec.wristTarget;
    elbow = solveElbow(
      shoulder,
      wrist,
      SEGMENTS.upperArm * s,
      SEGMENTS.forearm * s,
      -f
    );
  } else {
    elbow = add(shoulder, d(spec.upperArm ?? 180), SEGMENTS.upperArm * s);
    wrist = add(elbow, d(spec.forearm ?? 180), SEGMENTS.forearm * s);
  }
  const footDir = d(spec.foot ?? 90);
  const toe = add(ankle, footDir, SEGMENTS.foot * s);
  const heel = add(ankle, footDir, -0.02 * s);
  const nose = add(head, { x: f, y: 0 }, 0.025 * s);
  return {
    NOSE: nose,
    LEFT_EYE: add(head, { x: f * 0.015, y: -0.01 }),
    LEFT_EAR: head,
    LEFT_SHOULDER: shoulder,
    LEFT_ELBOW: elbow,
    LEFT_WRIST: wrist,
    LEFT_HIP: hip,
    LEFT_KNEE: knee,
    LEFT_ANKLE: ankle,
    LEFT_HEEL: heel,
    LEFT_FOOT_INDEX: toe,
    LEFT_INDEX: add(wrist, d(spec.forearm ?? 180), 0.03 * s),
  };
}

export type FrontBodySpec = {
  /** Mid-hip position (aspect-correct units). */
  hip: Vec;
  halfShoulder?: number;
  halfHip?: number;
  /** Horizontal distance of each ankle from the midline. */
  ankleSpread?: number;
  /** Horizontal distance of each knee from the midline. */
  kneeSpread?: number;
  /** Vertical hip→knee and knee→ankle projected lengths. */
  thighDrop?: number;
  shinDrop?: number;
  /** Arm angle from down (0 = hanging, 180 = overhead), both arms. */
  armRaise?: number;
  /** Per-side override of armRaise. */
  leftArmRaise?: number;
  rightArmRaise?: number;
  /** Lift of each knee (positive = knee higher), for marching. */
  leftKneeLift?: number;
  rightKneeLift?: number;
};

/**
 * Front-view figure facing the camera. The person's left appears on the
 * image's right (larger x), as in an unmirrored photo.
 */
export function frontBody(spec: FrontBodySpec): BodyPoints {
  const hs = spec.halfShoulder ?? 0.075;
  const hh = spec.halfHip ?? 0.055;
  const as = spec.ankleSpread ?? 0.06;
  const ks = spec.kneeSpread ?? as;
  const thigh = spec.thighDrop ?? SEGMENTS.thigh;
  const shin = spec.shinDrop ?? SEGMENTS.shin;
  const { hip } = spec;
  const shoulderY = hip.y - SEGMENTS.torso;
  const arm = (side: 1 | -1, raiseDeg: number) => {
    const sh = { x: hip.x + side * hs, y: shoulderY };
    // 0 = hanging down, 90 = sideways, 180 = overhead.
    const v = {
      x: side * Math.sin(raiseDeg * DEG),
      y: Math.cos(raiseDeg * DEG),
    };
    const elbow = add(sh, v, SEGMENTS.upperArm);
    const wrist = add(elbow, v, SEGMENTS.forearm);
    return { sh, elbow, wrist };
  };
  const leg = (side: 1 | -1, lift: number) => {
    const h = { x: hip.x + side * hh, y: hip.y };
    const knee = { x: hip.x + side * ks, y: hip.y + thigh - lift };
    const ankle = {
      x: hip.x + side * as,
      y: hip.y + thigh + shin - lift * 0.5,
    };
    return { h, knee, ankle };
  };
  const L = arm(1, spec.leftArmRaise ?? spec.armRaise ?? 0);
  const R = arm(-1, spec.rightArmRaise ?? spec.armRaise ?? 0);
  const LL = leg(1, spec.leftKneeLift ?? 0);
  const RL = leg(-1, spec.rightKneeLift ?? 0);
  const head = { x: hip.x, y: shoulderY - SEGMENTS.neck };
  return {
    NOSE: head,
    LEFT_EYE: { x: head.x + 0.015, y: head.y - 0.01 },
    RIGHT_EYE: { x: head.x - 0.015, y: head.y - 0.01 },
    LEFT_EAR: { x: head.x + 0.03, y: head.y },
    RIGHT_EAR: { x: head.x - 0.03, y: head.y },
    LEFT_SHOULDER: L.sh,
    RIGHT_SHOULDER: R.sh,
    LEFT_ELBOW: L.elbow,
    RIGHT_ELBOW: R.elbow,
    LEFT_WRIST: L.wrist,
    RIGHT_WRIST: R.wrist,
    LEFT_HIP: LL.h,
    RIGHT_HIP: RL.h,
    LEFT_KNEE: LL.knee,
    RIGHT_KNEE: RL.knee,
    LEFT_ANKLE: LL.ankle,
    RIGHT_ANKLE: RL.ankle,
    LEFT_HEEL: { x: LL.ankle.x, y: LL.ankle.y + 0.015 },
    RIGHT_HEEL: { x: RL.ankle.x, y: RL.ankle.y + 0.015 },
    LEFT_FOOT_INDEX: { x: LL.ankle.x + 0.01, y: LL.ankle.y + 0.03 },
    RIGHT_FOOT_INDEX: { x: RL.ankle.x - 0.01, y: RL.ankle.y + 0.03 },
  };
}

/** Deterministic PRNG (mulberry32) + Box–Muller for reproducible noise. */
export function seededNormal(seed: number): () => number {
  // eslint-disable-next-line no-bitwise
  let a = seed >>> 0;
  const uniform = () => {
    // eslint-disable-next-line no-bitwise
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    // eslint-disable-next-line no-bitwise
    t = Math.imul(t ^ (t >>> 15), t | 1);
    // eslint-disable-next-line no-bitwise
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    // eslint-disable-next-line no-bitwise
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => {
    const u = Math.max(uniform(), 1e-12);
    const v = uniform();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
}

export type RenderOptions = {
  /** width / height of the image (default 720/1280 portrait). */
  aspect?: number;
  /** Side view: copy the near (left) side to the far side at this visibility. */
  mirrorFarSide?: number | null;
  nearVisibility?: number;
  /** Standard deviation of position noise (fraction of image height). */
  noise?: number;
  rand?: () => number;
};

/** Converts body points (aspect-correct) to 33 normalized landmarks. */
export function toLandmarks(
  points: BodyPoints,
  opts: RenderOptions = {}
): Landmark[] {
  const aspect = opts.aspect ?? 720 / 1280;
  const vis = opts.nearVisibility ?? 0.95;
  const noise = opts.noise ?? 0;
  const rand = opts.rand ?? (() => 0);
  const lm: Landmark[] = Array.from({ length: LANDMARK_COUNT }, () => ({
    x: 0,
    y: 0,
    v: 0,
  }));
  const put = (index: number, p: Vec, v: number) => {
    lm[index] = {
      x: (p.x + noise * rand()) / aspect,
      y: p.y + noise * rand(),
      v,
    };
  };
  for (const [name, p] of Object.entries(points)) {
    if (p) put(LM[name as keyof typeof LM], p, vis);
  }
  if (opts.mirrorFarSide !== undefined && opts.mirrorFarSide !== null) {
    for (const name of Object.keys(points) as Array<keyof typeof LM>) {
      if (!name.startsWith('LEFT_')) continue;
      const rightName = name.replace('LEFT_', 'RIGHT_') as keyof typeof LM;
      const src = points[name];
      if (src && !points[rightName]) {
        put(LM[rightName], { x: src.x + 0.008, y: src.y }, opts.mirrorFarSide);
      }
    }
  }
  return lm;
}

export type SequenceOptions = {
  fps?: number;
  noise?: number;
  seed?: number;
  aspect?: number;
  startT?: number;
};

/**
 * Samples `pose(tMs)` at `fps` for `durationMs` into PoseFrames.
 * `pose` returns body points, or null for "no person" frames.
 */
export function renderSequence(
  pose: (tMs: number) => BodyPoints | null,
  durationMs: number,
  render: Omit<RenderOptions, 'rand' | 'noise' | 'aspect'>,
  opts: SequenceOptions = {}
): PoseFrame[] {
  const fps = opts.fps ?? 30;
  const aspect = opts.aspect ?? 720 / 1280;
  const rand = seededNormal(opts.seed ?? 1);
  const frames: PoseFrame[] = [];
  const step = 1000 / fps;
  const t0 = opts.startT ?? 0;
  for (let t = 0; t <= durationMs; t += step) {
    const pts = pose(t);
    const lm = pts
      ? toLandmarks(pts, { ...render, aspect, noise: opts.noise ?? 0, rand })
      : Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, v: 0 }));
    frames.push({
      t: Math.round(t0 + t),
      lm,
      src: 'mediapipe',
      width: Math.round(1280 * aspect),
      height: 1280,
      mirrored: false,
    });
  }
  return frames;
}

/**
 * Repetition profile: 0 at rest, rises smoothly to 1 at the bottom of each rep
 * and back. Reps last `repMs` with `restMs` between them, after `leadMs`.
 */
export function repProfile(
  t: number,
  reps: number,
  repMs: number,
  restMs: number,
  leadMs = 1000
): number {
  const local = t - leadMs;
  if (local < 0) return 0;
  const cycle = repMs + restMs;
  const i = Math.floor(local / cycle);
  if (i >= reps) return 0;
  const inRep = local - i * cycle;
  if (inRep > repMs) return 0;
  return (1 - Math.cos((2 * Math.PI * inRep) / repMs)) / 2;
}

/** Linear interpolation between two numbers. */
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
