/**
 * Reference movement (R21, ADR-0032): what the learner watches before a set.
 *
 * It is built by geometry, not taken from a person: a small file says how
 * low the pelvis goes, how far the shins lean and when each phase happens;
 * this module turns it into a 3D figure whose bones never change length and
 * whose feet never move. The trunk is not keyed: it leans exactly as much as
 * keeps the body's weight over the chosen point of the feet, which is what a
 * standing person has to do anyway.
 *
 * It is an illustration, not a standard to be measured against: the file
 * carries its provenance and its review status, and the app shows both.
 *
 * Axes: x to the person's left, y up, z forward. Lengths are fractions of
 * the figure's height.
 */
import type { Bilingual } from '../muscles/evidence';
import { HEAD_MASS, SEGMENT_TABLE } from '../muscles/load';
import { LANDMARK_COUNT, LM, type Landmark } from '../pose';

export type Vec3 = { x: number; y: number; z: number };

export type ReferenceSkeleton = {
  shank: number;
  thigh: number;
  /** Mid-hip to mid-shoulder. */
  trunk: number;
  /** Mid-shoulder to the middle of the head. */
  neck: number;
  upperArm: number;
  forearm: number;
  hand: number;
  /** Heel to toe tip, and where the ankle sits over that line. */
  foot: number;
  ankleHeight: number;
  /** Share of the foot behind the ankle. */
  heelBack: number;
  halfShoulder: number;
  halfHip: number;
};

/** One posture of the movement; the solver finds the rest. */
export type ReferenceKey = {
  /** Time, ms from the start of the repetition. */
  t: number;
  /** Lowering of the hips, 0 (standing) … 1 (the file's deepest). */
  depth: number;
  /** Arms: 0 hanging, 1 straight out in front at shoulder height. */
  arms: number;
};

export type ReferencePhase = {
  id: string;
  from: number;
  to: number;
  label: Bilingual;
  cue: Bilingual;
};

export type ReviewStatus = 'expert-review-pending' | 'expert-reviewed';

export type ReferenceMovement = {
  schemaVersion: 1;
  id: string;
  exerciseId: string;
  version: string;
  variation: Bilingual;
  kind: 'procedural';
  provenance: {
    author: string;
    method: Bilingual;
    license: string;
    /** Ids of content/evidence claims this file leans on. */
    evidence: string[];
  };
  review: {
    status: ReviewStatus;
    reviewer: string | null;
    date: string | null;
  };
  durationMs: number;
  skeleton: ReferenceSkeleton;
  bottom: {
    /** Knee flexion at the deepest posture shown, degrees (0 = straight). */
    kneeFlexionDeg: number;
    /** Forward lean of the shin there, seen from the side, degrees. */
    shinLeanDeg: number;
  };
  /** Where the weight stays, share of the foot from heel to toe. */
  balance: number;
  stance: {
    /** Ankle to ankle, times the shoulder width. */
    width: { narrow: number; middle: number; wide: number };
    /** Toes turned out, degrees; the choices offered, not a rule. */
    toeOutDeg: { min: number; default: number; max: number };
  };
  keys: ReferenceKey[];
  phases: ReferencePhase[];
};

export type StanceWidth = keyof ReferenceMovement['stance']['width'];
export type Stance = { width: StanceWidth; toeOutDeg: number };

export type Skeleton3D = {
  head: Vec3;
  shoulder: [Vec3, Vec3];
  elbow: [Vec3, Vec3];
  wrist: [Vec3, Vec3];
  hand: [Vec3, Vec3];
  hip: [Vec3, Vec3];
  knee: [Vec3, Vec3];
  ankle: [Vec3, Vec3];
  heel: [Vec3, Vec3];
  toe: [Vec3, Vec3];
};

const RAD = Math.PI / 180;
/** Left, right. */
const SIDE = [1, -1] as const;

const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const add = (a: Vec3, b: Vec3, k = 1): Vec3 =>
  v3(a.x + b.x * k, a.y + b.y * k, a.z + b.z * k);
const sub = (a: Vec3, b: Vec3): Vec3 => add(a, b, -1);
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const length3 = (a: Vec3) => Math.sqrt(dot(a, a));
const unit = (a: Vec3): Vec3 => add(v3(0, 0, 0), a, 1 / length3(a));
const mid = (a: Vec3, b: Vec3, k = 0.5): Vec3 => add(a, sub(b, a), k);

export function defaultStance(m: ReferenceMovement): Stance {
  return { width: 'middle', toeOutDeg: m.stance.toeOutDeg.default };
}

/** Minimum-jerk blend: speed is zero at both ends, as between two rests. */
export const ease = (k: number) => k * k * k * (10 + k * (6 * k - 15));

/** Depth and arms at a time of the repetition (clamped to it). */
export function poseAt(
  m: ReferenceMovement,
  tMs: number
): { depth: number; arms: number } {
  const t = Math.max(0, Math.min(m.durationMs, tMs));
  const i = Math.max(
    0,
    m.keys.findIndex((_, n) => n === m.keys.length - 1 || m.keys[n + 1]!.t > t)
  );
  const a = m.keys[i]!;
  const b = m.keys[Math.min(i + 1, m.keys.length - 1)]!;
  const k = b.t > a.t ? ease((t - a.t) / (b.t - a.t)) : 0;
  return {
    depth: a.depth + (b.depth - a.depth) * k,
    arms: a.arms + (b.arms - a.arms) * k,
  };
}

export function phaseAt(m: ReferenceMovement, tMs: number): ReferencePhase {
  const t = Math.max(0, Math.min(m.durationMs, tMs));
  return (
    m.phases.find((p) => t >= p.from && t < p.to) ??
    m.phases[m.phases.length - 1]!
  );
}

/** The feet: planted, the same for the whole repetition. */
function feet(m: ReferenceMovement, stance: Stance) {
  const s = m.skeleton;
  const half = s.halfShoulder * m.stance.width[stance.width];
  const out = stance.toeOutDeg * RAD;
  return SIDE.map((side) => {
    const dir = v3(side * Math.sin(out), 0, Math.cos(out));
    const ankle = v3(side * half, s.ankleHeight, 0);
    const under = v3(ankle.x, 0, ankle.z);
    return {
      ankle,
      heel: add(under, dir, -s.foot * s.heelBack),
      toe: add(under, dir, s.foot * (1 - s.heelBack)),
      dir,
    };
  });
}

/** Knee of a leg whose ends are known, bent towards `towards`. */
function kneeOf(
  ankle: Vec3,
  hip: Vec3,
  shank: number,
  thigh: number,
  towards: Vec3
): Vec3 | null {
  const axis = sub(hip, ankle);
  const d = length3(axis);
  if (d > shank + thigh || d < Math.abs(shank - thigh)) return null;
  const a = (shank * shank - thigh * thigh + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, shank * shank - a * a));
  const n = unit(axis);
  const bend = add(towards, n, -dot(towards, n));
  return add(add(ankle, n, a), unit(bend), h);
}

const bend = (hip: Vec3, knee: Vec3, ankle: Vec3) =>
  180 -
  Math.acos(
    Math.max(-1, Math.min(1, dot(unit(sub(hip, knee)), unit(sub(ankle, knee)))))
  ) /
    RAD;

/** Forward lean of a shin as seen from the side, degrees from upright. */
const shinLeanOf = (ankle: Vec3, knee: Vec3) =>
  Math.atan2(knee.z - ankle.z, knee.y - ankle.y) / RAD;

/**
 * The hips' place for a knee bend and a shin lean (both legs alike). The
 * bend fixes how far the hip is from the ankle; moving the hip forward or
 * back at that distance changes only the lean of the shin.
 */
function hipsFor(
  m: ReferenceMovement,
  stance: Stance,
  flexDeg: number,
  leanDeg: number
): { y: number; z: number } {
  const s = m.skeleton;
  const foot = feet(m, stance)[0]!;
  const reach = Math.sqrt(
    s.shank * s.shank +
      s.thigh * s.thigh +
      2 * s.shank * s.thigh * Math.cos(flexDeg * RAD)
  );
  const dx = s.halfHip - foot.ankle.x;
  const r = Math.sqrt(Math.max(0, reach * reach - dx * dx));
  const at = (a: number) =>
    v3(s.halfHip, foot.ankle.y + r * Math.cos(a), r * Math.sin(a));
  let lo = -80 * RAD;
  let hi = 60 * RAD;
  for (let i = 0; i < 50; i++) {
    const c = (lo + hi) / 2;
    const knee = kneeOf(foot.ankle, at(c), s.shank, s.thigh, foot.dir);
    if (knee && shinLeanOf(foot.ankle, knee) > leanDeg) hi = c;
    else lo = c;
  }
  const hip = at((lo + hi) / 2);
  return { y: hip.y, z: hip.z };
}

/** Centre of mass (de Leva segment masses, as in muscles/load.ts). */
export function centreOfMass(p: Skeleton3D): Vec3 {
  const T = SEGMENT_TABLE;
  let mass = 0;
  let sum = v3(0, 0, 0);
  const put = (m: number, at: Vec3) => {
    mass += m;
    sum = add(sum, at, m);
  };
  put(HEAD_MASS, p.head);
  put(
    T.trunk.mass,
    mid(
      mid(p.shoulder[0], p.shoulder[1]),
      mid(p.hip[0], p.hip[1]),
      T.trunk.centre
    )
  );
  for (const i of [0, 1] as const) {
    put(T.upperArm.mass, mid(p.shoulder[i], p.elbow[i], T.upperArm.centre));
    put(T.forearm.mass, mid(p.elbow[i], p.wrist[i], T.forearm.centre));
    put(T.hand.mass, mid(p.wrist[i], p.hand[i], T.hand.centre));
    put(T.thigh.mass, mid(p.hip[i], p.knee[i], T.thigh.centre));
    put(T.shank.mass, mid(p.knee[i], p.ankle[i], T.shank.centre));
    put(T.foot.mass, mid(p.heel[i], p.toe[i], T.foot.centre));
  }
  return add(v3(0, 0, 0), sum, 1 / mass);
}

/** Trunk lean of a posture, degrees from upright, positive forward. */
export function trunkLean(p: Skeleton3D): number {
  const up = sub(mid(p.shoulder[0], p.shoulder[1]), mid(p.hip[0], p.hip[1]));
  return Math.atan2(up.z, up.y) / RAD;
}

export function kneeFlexion(p: Skeleton3D, side: 0 | 1 = 0): number {
  return bend(p.hip[side], p.knee[side], p.ankle[side]);
}

/**
 * Standing posture of the figure: knees soft, not locked, and shins leaning
 * as much as puts the weight over the feet with an upright trunk.
 */
export const STANDING = { kneeDeg: 6, shinDeg: 5.7 } as const;

/** The figure at a depth 0…1 and an arm position. */
export function solvePose(
  m: ReferenceMovement,
  depth: number,
  arms: number,
  stance: Stance = defaultStance(m)
): Skeleton3D {
  const s = m.skeleton;
  const base = feet(m, stance);
  const to = (from: number, end: number) => from + (end - from) * depth;
  const { y, z } = hipsFor(
    m,
    stance,
    to(STANDING.kneeDeg, m.bottom.kneeFlexionDeg),
    to(STANDING.shinDeg, m.bottom.shinLeanDeg)
  );
  const hip = SIDE.map((side) => v3(side * s.halfHip, y, z));
  const knee = base.map((f, i) => {
    const k = kneeOf(f.ankle, hip[i]!, s.shank, s.thigh, f.dir);
    if (!k) throw new Error(`${m.id}: the leg cannot reach depth ${depth}`);
    return k;
  });
  const pairOf = <T>(xs: readonly T[]): [T, T] => [xs[0]!, xs[1]!];
  const build = (lean: number): Skeleton3D => {
    const up = v3(0, Math.cos(lean), Math.sin(lean));
    const midShoulder = add(v3(0, y, z), up, s.trunk);
    // The head stays closer to upright than the trunk.
    const headLean = lean * 0.6;
    const head = add(
      midShoulder,
      v3(0, Math.cos(headLean), Math.sin(headLean)),
      s.neck
    );
    const shoulder = SIDE.map((side) =>
      add(midShoulder, v3(side * s.halfShoulder, 0, 0))
    );
    // Hanging arms point down; raised ones point forward, level.
    const a = arms * 90 * RAD;
    const dir = v3(0, -Math.cos(a), Math.sin(a));
    const elbow = shoulder.map((p) => add(p, dir, s.upperArm));
    const wrist = elbow.map((p) => add(p, dir, s.forearm));
    const hand = wrist.map((p) => add(p, dir, s.hand));
    return {
      head,
      shoulder: pairOf(shoulder),
      elbow: pairOf(elbow),
      wrist: pairOf(wrist),
      hand: pairOf(hand),
      hip: pairOf(hip),
      knee: pairOf(knee),
      ankle: pairOf(base.map((f) => f.ankle)),
      heel: pairOf(base.map((f) => f.heel)),
      toe: pairOf(base.map((f) => f.toe)),
    };
  };
  // The lean that puts the weight over the feet: the centre of mass moves
  // forward with every degree of lean, so halving finds it.
  const heelZ = base[0]!.heel.z;
  const goal = heelZ + (base[0]!.toe.z - heelZ) * m.balance;
  let lo = -10 * RAD;
  let hi = 80 * RAD;
  for (let i = 0; i < 40; i++) {
    const c = (lo + hi) / 2;
    if (centreOfMass(build(c)).z < goal) lo = c;
    else hi = c;
  }
  return build((lo + hi) / 2);
}

export function solveAt(
  m: ReferenceMovement,
  tMs: number,
  stance?: Stance
): Skeleton3D {
  const { depth, arms } = poseAt(m, tMs);
  return solvePose(m, depth, arms, stance);
}

/**
 * Landmarks of the figure seen from a camera turned by `yawDeg` around it:
 * 0 from the front, 90 from the person's left side, 180 from behind. The
 * same 33 points a detector gives, so the avatar draws both alike. Image x
 * and y are fractions of a square frame; z grows away from the camera.
 */
export function project(p: Skeleton3D, yawDeg: number): Landmark[] {
  const c = Math.cos(yawDeg * RAD);
  const s = Math.sin(yawDeg * RAD);
  const at = (q: Vec3): Landmark => ({
    // Seen from the front, the person's left is on the image's right.
    x: 0.5 + (q.x * c - q.z * s) * FRAME_SCALE,
    y: 0.95 - q.y * FRAME_SCALE,
    z: -(q.z * c + q.x * s) * FRAME_SCALE,
    v: 1,
  });
  const lm: Landmark[] = Array.from({ length: LANDMARK_COUNT }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    v: 0,
  }));
  const put = (i: number, q: Vec3) => {
    lm[i] = at(q);
  };
  // The nose is only a direction for the plain head: a little in front.
  put(LM.NOSE, add(p.head, v3(0, 0, 0.05)));
  const pairs = [
    [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, p.shoulder],
    [LM.LEFT_ELBOW, LM.RIGHT_ELBOW, p.elbow],
    [LM.LEFT_WRIST, LM.RIGHT_WRIST, p.wrist],
    [LM.LEFT_INDEX, LM.RIGHT_INDEX, p.hand],
    [LM.LEFT_PINKY, LM.RIGHT_PINKY, p.hand],
    [LM.LEFT_HIP, LM.RIGHT_HIP, p.hip],
    [LM.LEFT_KNEE, LM.RIGHT_KNEE, p.knee],
    [LM.LEFT_ANKLE, LM.RIGHT_ANKLE, p.ankle],
    [LM.LEFT_HEEL, LM.RIGHT_HEEL, p.heel],
    [LM.LEFT_FOOT_INDEX, LM.RIGHT_FOOT_INDEX, p.toe],
  ] as const;
  for (const [l, r, q] of pairs) {
    put(l, q[0]);
    put(r, q[1]);
  }
  return lm;
}

/** The figure's height as a share of the square frame. */
export const FRAME_SCALE = 0.85;
