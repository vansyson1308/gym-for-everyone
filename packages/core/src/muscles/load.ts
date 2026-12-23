/**
 * Estimated load from the person's own posture (MV-3, ADR-0031): plain
 * statics of body segments seen from the side. It says how weight and joint
 * load are shared, never how active a muscle is.
 *
 * Assumptions, all fixed before the first measurement on a clip:
 * - Segment masses and centres are those of de Leva 1996 (J Biomech
 *   29:1223–1230), the mean of the values for women and men, since the app
 *   does not ask, as tabulated in the BMC notebooks (github.com/BMClab/BMC,
 *   CC BY 4.0); not yet checked against the paper's own table. The mass of the head is put at the nose: the ear, nearer to its
 *   centre, is a face point that this app drops (golden rule 4). The error
 *   is about a tenth of a metre on 7 % of the mass.
 * - Both sides do the same, so the side near the camera stands for both.
 * - The movement is slow: only gravity counts.
 * - Push-up: the floor holds the body at the toes and the middle of the
 *   palms, both on the floor, so the line between them is horizontal.
 * - Squat: the phone is upright, so image down is down; the floor force acts
 *   under the centre of mass.
 */
import type { EngineSnapshot } from '../engine';
import type { JointRef, Side } from '../joints';
import { SideSelector } from '../measures';
import { LM, type Landmark } from '../pose';
import { ViewMonitor } from '../view';

/** Mass as a share of the body, and centre as a share from the first end. */
type Segment = { mass: number; centre: number };

const mean = (f: Segment, m: Segment): Segment => ({
  mass: (f.mass + m.mass) / 2,
  centre: (f.centre + m.centre) / 2,
});

/** [women, men] of de Leva 1996; ends as named here. */
export const SEGMENT_TABLE = {
  /** Mid-shoulder to mid-hip ("Trunk", MIDS–MIDH). */
  trunk: mean(
    { mass: 0.4257, centre: 0.3782 },
    { mass: 0.4346, centre: 0.431 }
  ),
  /** Shoulder to elbow. */
  upperArm: mean(
    { mass: 0.0255, centre: 0.5754 },
    { mass: 0.0271, centre: 0.5772 }
  ),
  /** Elbow to wrist. */
  forearm: mean(
    { mass: 0.0138, centre: 0.4559 },
    { mass: 0.0162, centre: 0.4574 }
  ),
  /** Wrist to knuckle. */
  hand: mean({ mass: 0.0056, centre: 0.7474 }, { mass: 0.0061, centre: 0.79 }),
  /** Hip to knee. */
  thigh: mean(
    { mass: 0.1478, centre: 0.3612 },
    { mass: 0.1416, centre: 0.4095 }
  ),
  /** Knee to ankle. */
  shank: mean(
    { mass: 0.0481, centre: 0.4352 },
    { mass: 0.0433, centre: 0.4395 }
  ),
  /** Heel to toe. */
  foot: mean(
    { mass: 0.0129, centre: 0.4014 },
    { mass: 0.0137, centre: 0.4415 }
  ),
} as const;
/** Head and neck, at the nose. */
export const HEAD_MASS = (0.0668 + 0.0694) / 2;

type Pt = { x: number; y: number };
export type SidePose = Record<
  | 'nose'
  | 'shoulder'
  | 'elbow'
  | 'wrist'
  | 'knuckle'
  | 'hip'
  | 'knee'
  | 'ankle'
  | 'heel'
  | 'toe',
  Pt
>;

type Mass = { m: number; x: number; y: number };

const on = (s: Segment, a: Pt, b: Pt, count = 2): Mass => ({
  m: s.mass * count,
  x: a.x + (b.x - a.x) * s.centre,
  y: a.y + (b.y - a.y) * s.centre,
});

function sum(parts: readonly Mass[]): Mass {
  const m = parts.reduce((s, p) => s + p.m, 0);
  return {
    m,
    x: parts.reduce((s, p) => s + p.m * p.x, 0) / m,
    y: parts.reduce((s, p) => s + p.m * p.y, 0) / m,
  };
}

/** Head, arms and trunk; then the pairs of leg segments. */
function masses(p: SidePose) {
  const T = SEGMENT_TABLE;
  return {
    upper: [
      { m: HEAD_MASS, ...p.nose },
      on(T.trunk, p.shoulder, p.hip, 1),
      on(T.upperArm, p.shoulder, p.elbow),
      on(T.forearm, p.elbow, p.wrist),
      on(T.hand, p.wrist, p.knuckle),
    ],
    thighs: on(T.thigh, p.hip, p.knee),
    shanks: on(T.shank, p.knee, p.ankle),
    feet: on(T.foot, p.heel, p.toe),
  };
}

/** Centre of mass of the whole body. */
export function bodyCentre(p: SidePose): Pt {
  const b = masses(p);
  const { x, y } = sum([...b.upper, b.thighs, b.shanks, b.feet]);
  return { x, y };
}

/**
 * Share of the body weight on the hands in a push-up, 0..1; null when the
 * knees rest on the floor or the pose cannot be a push-up.
 */
export function handLoad(p: SidePose): number | null {
  const palm = {
    x: (p.wrist.x + p.knuckle.x) / 2,
    y: (p.wrist.y + p.knuckle.y) / 2,
  };
  const fx = palm.x - p.toe.x;
  const fy = palm.y - p.toe.y;
  const len2 = fx * fx + fy * fy;
  if (!(len2 > 0)) return null;
  // Height over the floor line, on the side of the shoulder.
  const height = (q: Pt) => (q.x - p.toe.x) * fy - (q.y - p.toe.y) * fx;
  const up = Math.sign(height(p.shoulder));
  // Kneeling, the knee touches the floor and the ankle is above it. On the
  // toes both are off the floor, the ankle by the length of the foot, so the
  // knee may well be the lower one at the bottom of a rep.
  if (height(p.knee) * up <= (height(p.ankle) * up) / 2) return null;
  const c = bodyCentre(p);
  const share = ((c.x - p.toe.x) * fx + (c.y - p.toe.y) * fy) / len2;
  return share > 0 && share < 1 ? share : null;
}

export type JointLoad = {
  /**
   * Moment of the weight above the joint, over body weight × leg length:
   * positive when it bends the joint, so that the front of the thigh (knee)
   * or the back of the hip must hold it; negative when it straightens it.
   */
  knee: number;
  hip: number;
};

/** Squat: load on the knees and hips from where the weight above them is. */
export function squatLoad(p: SidePose): JointLoad | null {
  const leg =
    Math.hypot(p.hip.x - p.knee.x, p.hip.y - p.knee.y) +
    Math.hypot(p.knee.x - p.ankle.x, p.knee.y - p.ankle.y);
  const facing = Math.sign(p.toe.x - p.heel.x);
  if (!(leg > 0) || facing === 0) return null;
  const b = masses(p);
  const upper = sum(b.upper);
  const above = sum([...b.upper, b.thighs]);
  return {
    knee: (above.m * facing * (p.knee.x - above.x)) / leg,
    hip: (upper.m * facing * (upper.x - p.hip.x)) / leg,
  };
}

/** Below this sum the loads are too small for their balance to mean much. */
const SMALL_LOAD = 0.1;

/**
 * Where the load of a squat leans: 0 all on the knees, 0.5 even, 1 all on
 * the hips. Stays near the middle while both are small (standing).
 */
export function loadBalance(l: JointLoad): number {
  const knee = Math.max(0, l.knee);
  const hip = Math.max(0, l.hip);
  return 0.5 + (hip - knee) / (2 * Math.max(knee + hip, SMALL_LOAD));
}

const JOINTS: ReadonlyArray<[keyof SidePose, string]> = [
  ['shoulder', 'SHOULDER'],
  ['elbow', 'ELBOW'],
  ['wrist', 'WRIST'],
  ['knuckle', 'INDEX'],
  ['hip', 'HIP'],
  ['knee', 'KNEE'],
  ['ankle', 'ANKLE'],
  ['heel', 'HEEL'],
  ['toe', 'FOOT_INDEX'],
];
/** Every joint the sum needs must be at least this sure. */
export const LOAD_MIN_VISIBILITY = 0.5;

/** The near side of the body, or null when one joint is not sure. */
export function sidePose(
  lm: readonly Landmark[],
  side: Side,
  aspect: number
): SidePose | null {
  const out = {} as SidePose;
  for (const [name, id] of [['nose', 'NOSE'] as const, ...JOINTS]) {
    const key = name === 'nose' ? id : `${side.toUpperCase()}_${id}`;
    const q = lm[LM[key as keyof typeof LM]];
    if (!q || !(q.v >= LOAD_MIN_VISIBILITY)) return null;
    if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) return null;
    out[name] = { x: q.x * aspect, y: q.y };
  }
  return out;
}

export type PostureLoad =
  { kind: 'hands'; share: number } | ({ kind: 'legs' } & JointLoad);

const SIDE_JOINTS: JointRef[] = ['shoulder', 'hip', 'knee', 'ankle'];

/**
 * Reads the load of the two exercises it exists for, frame by frame. The
 * view must have settled on the side (ViewMonitor, as for counting): one
 * frame that looks like a side view, of a person who turns, is not enough.
 */
export class LoadMeter {
  private readonly sides = new SideSelector('best');
  private readonly view = new ViewMonitor('side');
  /**
   * The first answer comes from half the window (QC-R21 §7.2). Every later
   * one rests on the full window, so a second of noise hides nothing.
   */
  private readonly early = new ViewMonitor('side', {
    windowMs: 1000,
    minFrames: 5,
  });

  private value: PostureLoad | null = null;
  private counted = false;

  constructor(private readonly exerciseId: string) {}

  /** Load of the last frame; null when view, posture or a joint is unsure. */
  get load(): PostureLoad | null {
    return this.value;
  }

  /**
   * What the app may show: the load, once the engine has counted a rep of
   * the set. Someone who walks past sideways is seen from the side too.
   */
  get shown(): PostureLoad | null {
    return this.counted ? this.value : null;
  }

  update(
    snap: EngineSnapshot,
    lm: readonly Landmark[] | null,
    aspect: number
  ): void {
    this.counted = snap.reps.total > 0;
    this.value = this.read(snap, lm, aspect);
  }

  private read(
    snap: EngineSnapshot,
    lm: readonly Landmark[] | null,
    aspect: number
  ): PostureLoad | null {
    if (this.exerciseId !== 'pushup' && this.exerciseId !== 'squat')
      return null;
    this.view.update(snap.t, snap.view);
    if (!this.view.confirmed) this.early.update(snap.t, snap.view);
    const view = this.view.confirmed ? this.view : this.early;
    if (
      !lm ||
      !view.confirmed ||
      view.current !== 'side' ||
      snap.view !== 'side' ||
      snap.viewMismatch !== null ||
      snap.pose !== 'ok' ||
      snap.posture !== 'ok'
    )
      return null;
    const p = sidePose(lm, this.sides.select(lm, SIDE_JOINTS), aspect);
    if (!p) return null;
    if (this.exerciseId === 'pushup') {
      const share = handLoad(p);
      return share === null ? null : { kind: 'hands', share };
    }
    const load = squatLoad(p);
    return load && { kind: 'legs', ...load };
  }
}
