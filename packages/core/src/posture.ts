/**
 * Posture gate: "is the person in the starting position of this exercise?"
 * The family geometry follows the upstream react-native-nitro-pose-exercises
 * native code (MIT, see NOTICE), moved to TypeScript and made time-based.
 */
import type { PostureFamily, PostureGateDef } from './exercise';
import { minVisibility, type JointRef, type Side } from './joints';
import type { Landmark } from './pose';
import { LM } from './pose';

function seen(p: Landmark | undefined, t: number): p is Landmark {
  return !!p && p.v > t;
}

/**
 * Posture gate v2 (R06, docs/adr/0004-rep-counter-v2.md §8): every threshold
 * is an angle or a multiple of the person's own torso length, measured in
 * aspect-correct image units, so the check does not depend on how far the
 * person stands from the camera or on the frame size.
 */
export const POSTURE_V2 = {
  /** prone/supine: the body (or the legs) within this angle of horizontal. */
  lyingMaxTiltDeg: 35,
  /** prone: shoulder-to-ankle horizontal extent, in torso lengths. */
  proneMinExtent: 1.5,
  /** prone: a wrist may not be above the shoulder by more than this. */
  proneWristAbove: 0.25,
  /**
   * supine: hip-to-ankle horizontal extent, in torso lengths. Heels pulled
   * in to the buttocks still leave the ankle about half a thigh (≈ 0.4
   * torso) from the hip; MM-Fit w20 crunches measure 0.64-0.82 (R06). The
   * tilt limit is what rejects chairs and standing.
   */
  supineMinExtent: 0.4,
  /** standing: torso within this angle of vertical. */
  standingMaxTorsoDeg: 60,
  /** standing: ankles at least this far below the hips. */
  standingMinLeg: 0.5,
  /** standing: hips at most this far below the knees (deep squat). */
  standingHipBelowKnee: 0.3,
  /** seated/kneeling/side plank: a "level" difference, in torso lengths. */
  level: 0.8,
  /** side plank: one shoulder above the other by at least this. */
  stackedShoulders: 0.3,
  /** seated: shoulders above hips by at least this. */
  seatedMinTorso: 0.2,
  /**
   * standing: walking, not exercising, when the hips' horizontal range over
   * `travelWindowMs` exceeds `travelMaxTorso` torso lengths. Squats stay
   * within 0.5 and forward lunges within 1.56 torso lengths on the dev set
   * (R06, MM-Fit w05/w16/w19/w20, 4 s window); walking at a slow 0.5 m/s
   * covers 2 m ≈ 4 torso lengths in 4 s, and pacing a 1.5 m span still
   * reaches 2 m-equivalent ranges across a turn. Enter at 2.0 (≈ 30 % above
   * the largest lunge), leave below 1.7 so a lunge set can follow a walk.
   */
  travelWindowMs: 4000,
  travelMaxTorso: 2.0,
  /** Hysteresis: walking ends only when the range falls below this. */
  travelStopTorso: 1.7,
  /**
   * standing, start pose (ADR-0021): at the top of a rep the person stands
   * upright, so the shoulders are about one torso length above the hips
   * along the image vertical, seen from the side or from the front. Bent
   * over at the hips, the trunk rises a fraction of its length. The gate
   * above stays wide (60° of lean) because it must hold through the whole
   * movement; this bound only decides whether a cycle may be held as
   * evidence that a set starts. 0.7 × p1 of the largest rise at the top of
   * the held cycles of dev positive sets, rounded down to 0.05 (the rule of
   * ADR-0011): p1 0.83 over squat, lunge and lateral raise, mp-full, clean,
   * σ 0.003 / 0.005 and the dark, blur and lowres replays; leave-one-
   * subject-out lost no exact run (tools/fixtures/startStudy.ts).
   */
  standingStartMinRise: 0.55,
  /**
   * standing, upright at the top (ADR-0027): asked of the cycles that left
   * a rest, not of the half a bounce at the bottom cuts off. 0.7 ≈ cos 45°:
   * below it the trunk is nearer to lying than to standing. People sitting
   * down on or leaning over a chair top at 0.57–0.64; the held cycles of
   * dev squat sets have p1 0.90.
   */
  standingUprightRise: 0.7,
} as const;

/**
 * Detects walking (R06, ADR-0004 §8): the net horizontal displacement of the
 * hips over the last `travelWindowMs`, in torso lengths.
 */
export class TravelMonitor {
  private hist: Array<{ t: number; x: number; torso: number }> = [];
  private travelling = false;

  /** Returns true while the person is travelling across the image. */
  update(t: number, lm: readonly Landmark[], aspect: number): boolean {
    const ls = lm[LM.LEFT_SHOULDER];
    const rs = lm[LM.RIGHT_SHOULDER];
    const lh = lm[LM.LEFT_HIP];
    const rh = lm[LM.RIGHT_HIP];
    if (!ls || !rs || !lh || !rh) return false;
    const hx = ((lh.x + rh.x) / 2) * aspect;
    const hy = (lh.y + rh.y) / 2;
    const sx = ((ls.x + rs.x) / 2) * aspect;
    const sy = (ls.y + rs.y) / 2;
    const torso = Math.hypot(sx - hx, sy - hy);
    if (!(torso > 0)) return false;
    this.hist.push({ t, x: hx, torso });
    while (
      this.hist.length &&
      this.hist[0]!.t < t - POSTURE_V2.travelWindowMs
    ) {
      this.hist.shift();
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (const h of this.hist) {
      lo = Math.min(lo, h.x);
      hi = Math.max(hi, h.x);
    }
    const ref = [...this.hist.map((h) => h.torso)].sort((a, b) => a - b)[
      Math.floor(this.hist.length / 2)
    ]!;
    const range = (hi - lo) / ref;
    if (range > POSTURE_V2.travelMaxTorso) this.travelling = true;
    else if (range < POSTURE_V2.travelStopTorso) this.travelling = false;
    return this.travelling;
  }

  reset(): void {
    this.hist = [];
    this.travelling = false;
  }
}

type P = { x: number; y: number };

/** Angle of the segment a→b from horizontal, 0..90 degrees. */
function tiltFromHorizontal(a: P, b: P): number {
  return (Math.atan2(Math.abs(b.y - a.y), Math.abs(b.x - a.x)) * 180) / Math.PI;
}

/**
 * Midpoint of the seen ones of two landmarks, x aspect-corrected; null when
 * neither is seen. The posture families measure the trunk on midpoints, so
 * a left/right label swap changes nothing.
 */
function midOf(
  lm: readonly Landmark[],
  a: number,
  b: number,
  threshold: number,
  aspect: number
): P | null {
  const pts = [lm[a], lm[b]].filter((p): p is Landmark => seen(p, threshold));
  if (pts.length === 0) return null;
  return {
    x: (pts.reduce((s, p) => s + p.x, 0) / pts.length) * aspect,
    y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  };
}

/**
 * How far the shoulders are above the hips along the image vertical, in
 * image heights (negative when below), measured on the midpoints like the
 * posture families (ADR-0021). NaN when the shoulders or the hips are not
 * seen.
 */
export function trunkRise(
  lm: readonly Landmark[],
  threshold: number,
  aspect = 1
): number {
  const sh = midOf(lm, LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, threshold, aspect);
  const hip = midOf(lm, LM.LEFT_HIP, LM.RIGHT_HIP, threshold, aspect);
  return sh && hip ? hip.y - sh.y : Number.NaN;
}

/**
 * Smallest trunk rise, in the person's torso lengths, that is the start
 * pose of a posture family (ADR-0021); null for a family that declares
 * none.
 */
export function startMinRise(family: PostureFamily): number | null {
  return family === 'standingUpright' ? POSTURE_V2.standingStartMinRise : null;
}

/** Trunk rise of a cycle that left a rest upright (ADR-0027), or null. */
export function uprightRise(family: PostureFamily): number | null {
  return family === 'standingUpright' ? POSTURE_V2.standingUprightRise : null;
}

/**
 * Geometric check of a posture family on raw normalized landmarks.
 * `aspect` = image width / height (x is scaled by it so angles are true).
 */
export function isPostureFamily(
  lm: readonly Landmark[],
  family: PostureFamily,
  threshold: number,
  aspect = 1
): boolean {
  if (family === 'none') return true;
  const mid = (a: number, b: number): P | null =>
    midOf(lm, a, b, threshold, aspect);
  const sh = mid(LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER);
  const hip = mid(LM.LEFT_HIP, LM.RIGHT_HIP);
  // "Not seen clearly, not counted" (QC-R04): every family needs the torso.
  if (!sh || !hip) return false;
  const torso = Math.hypot(sh.x - hip.x, sh.y - hip.y);
  if (torso <= 0) return false;
  const knee = mid(LM.LEFT_KNEE, LM.RIGHT_KNEE);
  const ankle = mid(LM.LEFT_ANKLE, LM.RIGHT_ANKLE);
  const wrist = mid(LM.LEFT_WRIST, LM.RIGHT_WRIST);
  const k = POSTURE_V2;
  /** Image-down distance from a to b in torso lengths (b below a > 0). */
  const below = (a: P, b: P) => (b.y - a.y) / torso;

  switch (family) {
    case 'horizontalProne': {
      // Side view only (the front-view branch is gone, R06): shoulders and
      // ankles on one near-horizontal line, far apart, hands not raised.
      // Hips may sit above or below the line: that is a form fault, not a
      // different posture.
      if (!ankle) return false;
      if (tiltFromHorizontal(sh, ankle) > k.lyingMaxTiltDeg) return false;
      if (Math.abs(ankle.x - sh.x) / torso < k.proneMinExtent) return false;
      return !wrist || below(sh, wrist) > -k.proneWristAbove;
    }
    case 'supine': {
      // Lying on the back: the lower body rests on the floor (hips and feet
      // level, feet away from the hips). The torso is free: it is what
      // moves in a sit-up or crunch.
      if (!ankle) return false;
      if (tiltFromHorizontal(hip, ankle) > k.lyingMaxTiltDeg) return false;
      return Math.abs(ankle.x - hip.x) / torso >= k.supineMinExtent;
    }
    case 'standingUpright': {
      const torsoFromVertical = 90 - tiltFromHorizontal(sh, hip);
      if (sh.y >= hip.y || torsoFromVertical > k.standingMaxTorsoDeg) {
        return false;
      }
      if (knee && below(knee, hip) > k.standingHipBelowKnee) return false;
      if (ankle) {
        if (below(hip, ankle) < k.standingMinLeg) return false;
        if (knee && knee.y >= ankle.y) return false;
      }
      return !!(knee || ankle);
    }
    case 'seated': {
      if (below(sh, hip) < k.seatedMinTorso) return false;
      return !knee || Math.abs(hip.y - knee.y) / torso < k.level;
    }
    case 'sidePlank': {
      // Body line well off vertical, and the shoulders stacked one above the
      // other (a front plank seen from the side has them level).
      const ls = lm[LM.LEFT_SHOULDER];
      const rs = lm[LM.RIGHT_SHOULDER];
      if (!seen(ls, threshold) || !seen(rs, threshold)) return false;
      const end = ankle ?? knee;
      if (!end || tiltFromHorizontal(sh, end) > 45) return false;
      return Math.abs(ls.y - rs.y) / torso >= k.stackedShoulders;
    }
    case 'inverted': {
      if (!ankle) return false;
      return hip.y < sh.y && hip.y < ankle.y;
    }
    case 'kneeling': {
      if (!knee) return false;
      // On all fours / knee push-up: knees on the floor near the ankles and a
      // torso closer to horizontal than upright.
      return (
        knee.y > hip.y &&
        (!ankle || Math.abs(knee.y - ankle.y) / torso < 0.4) &&
        Math.abs(sh.y - hip.y) / torso < k.level
      );
    }
  }
}

export type GateState = 'unknown' | 'ok' | 'lost';
export type GateChange = 'ok' | 'lost' | null;

/**
 * Time-based hysteresis around the posture check. Starts `unknown`; becomes
 * `ok` after the posture passes for `okAfterMs`, `lost` after it fails for
 * `lostAfterMs`.
 */
export class PostureGate {
  state: GateState = 'unknown';
  private passSince: number | null = null;
  private failSince: number | null = null;
  private readonly okAfterMs: number;
  private readonly lostAfterMs: number;

  constructor(
    private readonly def: PostureGateDef,
    holdMode = false
  ) {
    this.okAfterMs = def.okAfterMs ?? 300;
    // Static holds flicker more (occlusion, low motion), so be more tolerant.
    this.lostAfterMs = def.lostAfterMs ?? (holdMode ? 2000 : 1000);
  }

  /** Instant check: family geometry + required joints visible. */
  check(lm: readonly Landmark[], side: Side, aspect = 1): boolean {
    const { family, minVisibility: t, required } = this.def;
    if (required && required.length > 0) {
      if (minVisibility(lm, required as JointRef[], side) < t) return false;
    }
    return isPostureFamily(lm, family, t, aspect);
  }

  update(pass: boolean, t: number): GateChange {
    if (pass) {
      this.failSince = null;
      if (this.passSince === null) this.passSince = t;
      if (this.state !== 'ok' && t - this.passSince >= this.okAfterMs) {
        this.state = 'ok';
        return 'ok';
      }
    } else {
      this.passSince = null;
      if (this.failSince === null) this.failSince = t;
      if (this.state === 'ok' && t - this.failSince >= this.lostAfterMs) {
        this.state = 'lost';
        return 'lost';
      }
    }
    return null;
  }

  /** Time the posture has been failing (0 when passing). */
  failingFor(t: number): number {
    return this.failSince === null ? 0 : t - this.failSince;
  }

  reset(): void {
    this.state = 'unknown';
    this.passSince = null;
    this.failSince = null;
  }
}
