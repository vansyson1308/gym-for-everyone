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

/** Geometric check of a posture family on raw normalized landmarks. */
export function isPostureFamily(
  lm: readonly Landmark[],
  family: PostureFamily,
  threshold: number
): boolean {
  if (family === 'none') return true;
  const ls = lm[LM.LEFT_SHOULDER];
  const rs = lm[LM.RIGHT_SHOULDER];
  const lh = lm[LM.LEFT_HIP];
  const rh = lm[LM.RIGHT_HIP];
  const lk = lm[LM.LEFT_KNEE];
  const rk = lm[LM.RIGHT_KNEE];
  const la = lm[LM.LEFT_ANKLE];
  const ra = lm[LM.RIGHT_ANKLE];
  const lw = lm[LM.LEFT_WRIST];
  const rw = lm[LM.RIGHT_WRIST];

  // At least one shoulder is required (side views hide the far one).
  const lsSeen = seen(ls, threshold);
  const rsSeen = seen(rs, threshold);
  if (!lsSeen && !rsSeen) return false;
  const avgY = (a: Landmark | undefined, b: Landmark | undefined) => {
    const pts = [a, b].filter((p): p is Landmark => seen(p, threshold));
    return pts.length === 0
      ? null
      : pts.reduce((s, p) => s + p.y, 0) / pts.length;
  };
  const avgX = (a: Landmark | undefined, b: Landmark | undefined) => {
    const pts = [a, b].filter((p): p is Landmark => seen(p, threshold));
    return pts.length === 0
      ? null
      : pts.reduce((s, p) => s + p.x, 0) / pts.length;
  };

  const shoulderY = avgY(ls, rs)!;
  const shoulderX = avgX(ls, rs)!;
  const hipY = avgY(lh, rh);
  const hipX = avgX(lh, rh);
  const kneeY = avgY(lk, rk);
  const ankleY = avgY(la, ra);
  const wristY = avgY(lw, rw);
  const shoulderWidth =
    lsSeen && rsSeen ? Math.abs((ls as Landmark).x - (rs as Landmark).x) : 0;

  switch (family) {
    case 'horizontalProne':
    case 'supine': {
      // Side view: shoulders, hips (and ankles) in one horizontal band.
      if (hipY !== null) {
        const ys = [shoulderY, hipY, ...(ankleY !== null ? [ankleY] : [])];
        if (Math.max(...ys) - Math.min(...ys) < 0.25) return true;
      }
      // Front view of a push-up: hands at or below shoulder level.
      if (wristY === null) return false;
      return wristY > shoulderY - 0.08 && shoulderWidth > 0.06;
    }
    case 'standingUpright': {
      if (hipY === null) return shoulderWidth > 0.08;
      if (kneeY === null) return shoulderY < hipY - 0.05;
      return (
        shoulderY < hipY - 0.05 &&
        hipY < kneeY + 0.05 &&
        (ankleY === null || kneeY < ankleY)
      );
    }
    case 'seated': {
      if (hipY === null) return shoulderWidth > 0.08;
      if (kneeY === null) return shoulderY < hipY - 0.05;
      return shoulderY < hipY - 0.05 && Math.abs(hipY - kneeY) < 0.2;
    }
    case 'sidePlank': {
      if (hipY === null || hipX === null) return false;
      return (
        Math.abs(shoulderY - hipY) < 0.2 && Math.abs(shoulderX - hipX) < 0.15
      );
    }
    case 'inverted': {
      if (hipY === null || ankleY === null) return false;
      return hipY < shoulderY && hipY < ankleY;
    }
    case 'kneeling': {
      if (hipY === null || kneeY === null) return false;
      // On all fours / knee push-up: knees on the floor near the ankles and a
      // torso closer to horizontal than upright.
      return (
        kneeY > hipY &&
        (ankleY === null || Math.abs(kneeY - ankleY) < 0.1) &&
        Math.abs(shoulderY - hipY) < 0.2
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
  check(lm: readonly Landmark[], side: Side): boolean {
    const { family, minVisibility: t, required } = this.def;
    if (required && required.length > 0) {
      if (minVisibility(lm, required as JointRef[], side) < t) return false;
    }
    return isPostureFamily(lm, family, t);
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
