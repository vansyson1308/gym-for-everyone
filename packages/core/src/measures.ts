import type { AngleDef, CameraView, SideChoice } from './exercise';
import { distance, heightAboveLine, jointAngle, tiltAngle } from './geometry';
import {
  isSideless,
  minVisibility,
  resolvePoint,
  STANCE_ANKLE,
  type JointRef,
  type Point,
  type Side,
} from './joints';
import type { Landmark } from './pose';
import { StanceTracker } from './stance';

/** Visibility margin the other side needs before `best` switches sides. */
const SIDE_SWITCH_MARGIN = 0.15;

function usesSides(refs: readonly JointRef[]): boolean {
  return refs.some((r) => isSideless(r));
}

/** Measures one angle definition on a fixed side; NaN if not visible. */
export function measureAngleOnSide(
  def: AngleDef,
  lm: readonly Landmark[],
  side: Side,
  aspect: number,
  minVis: number
): number {
  const pts = def.points.map((ref) => resolvePoint(lm, ref, side, aspect));
  const seen = (p: Point | null | undefined): p is Point =>
    !!p && p.v >= minVis;
  if (def.kind === 'clearance') {
    // The support is whichever of elbow/wrist is visible and lower.
    const [target, s1, s2, foot] = pts;
    if (!seen(target) || !seen(foot)) return Number.NaN;
    const supports = [s1, s2].filter(seen);
    if (supports.length === 0) return Number.NaN;
    const support = supports.reduce((a, b) => (b.y > a.y ? b : a));
    return heightAboveLine(target, support, foot);
  }
  if (pts.some((p) => !seen(p))) return Number.NaN;
  switch (def.kind) {
    case 'tilt':
      return tiltAngle(pts[0]!, pts[1]!, def.reference);
    case 'tiltDiff':
      return (
        tiltAngle(pts[0]!, pts[1]!, def.reference) -
        tiltAngle(pts[2]!, pts[3]!, def.reference)
      );
    case 'height':
      return pts[0]!.y - pts[1]!.y;
    default:
      return jointAngle(pts[0]!, pts[1]!, pts[2]!);
  }
}

/**
 * Chooses a side for sideless refs. `best` keeps the current side until the
 * other side is clearly more visible, which avoids flicker in side views where
 * the far limbs are half hidden.
 */
export class SideSelector {
  private current: Side | null = null;

  constructor(private readonly choice: SideChoice = 'best') {}

  select(lm: readonly Landmark[], refs: readonly JointRef[]): Side {
    if (this.choice === 'left' || this.choice === 'right') return this.choice;
    const l = minVisibility(lm, refs, 'left');
    const r = minVisibility(lm, refs, 'right');
    if (this.current === null) {
      this.current = r > l ? 'right' : 'left';
    } else {
      const other: Side = this.current === 'left' ? 'right' : 'left';
      const cur = this.current === 'left' ? l : r;
      const oth = other === 'left' ? l : r;
      if (oth > cur + SIDE_SWITCH_MARGIN) this.current = other;
    }
    return this.current;
  }

  reset(): void {
    this.current = null;
  }
}

/** Per-frame angle values keyed by angle id (NaN = not measurable). */
export type AngleValues = Record<string, number>;

type StancePair = { left: AngleDef; right: AngleDef };

const usesStance = (def: AngleDef) => def.points.includes(STANCE_ANKLE);

/** `def` with `stance_ankle` replaced by the given side's ankle. */
function onStance(def: AngleDef, side: Side): AngleDef {
  return {
    ...def,
    points: def.points.map((p) => (p === STANCE_ANKLE ? `${side}_ankle` : p)),
  } as AngleDef;
}

export class AngleMeter {
  private readonly selectors = new Map<string, SideSelector>();
  /** Tracks `stance_ankle` (ADR-0025); only for defs that use it. */
  private readonly stance: StanceTracker | null;
  private readonly stanceDefs = new Map<string, StancePair>();
  private stanceSide: Side | null = null;

  constructor(
    private readonly defs: readonly AngleDef[],
    private readonly minVis: number
  ) {
    for (const def of defs) {
      this.selectors.set(def.id, new SideSelector(def.side ?? 'best'));
      if (usesStance(def)) {
        this.stanceDefs.set(def.id, {
          left: onStance(def, 'left'),
          right: onStance(def, 'right'),
        });
      }
    }
    this.stance = this.stanceDefs.size > 0 ? new StanceTracker(minVis) : null;
  }

  /**
   * Per-frame values. `t` (ms) feeds the stance tracker of `stance_ankle`;
   * without it `stance_ankle` is the lower ankle (stateless).
   */
  measure(lm: readonly Landmark[], aspect: number, t?: number): AngleValues {
    this.stanceSide =
      this.stance && t !== undefined ? this.stance.update(lm, aspect, t) : null;
    const out: AngleValues = {};
    for (const def of this.defs) {
      out[def.id] = this.measureOne(def, lm, aspect);
    }
    return out;
  }

  /** Stance side the tracker has settled on (null: undecided or unused). */
  get stanceSideNow(): Side | null {
    return this.stanceSide;
  }

  private measureOne(
    def: AngleDef,
    lm: readonly Landmark[],
    aspect: number
  ): number {
    return this.measureRaw(def, lm, aspect) + (def.valueOffset ?? 0);
  }

  private measureRaw(
    def: AngleDef,
    lm: readonly Landmark[],
    aspect: number
  ): number {
    const stanceDef = this.stanceDefs.get(def.id);
    if (stanceDef && this.stanceSide) {
      return measureAngleOnSide(
        stanceDef[this.stanceSide],
        lm,
        this.stanceSide,
        aspect,
        this.minVis
      );
    }
    if (!usesSides(def.points)) {
      return measureAngleOnSide(def, lm, 'left', aspect, this.minVis);
    }
    if (def.side === 'mean' || def.side === 'min' || def.side === 'max') {
      const l = measureAngleOnSide(def, lm, 'left', aspect, this.minVis);
      const r = measureAngleOnSide(def, lm, 'right', aspect, this.minVis);
      if (Number.isNaN(l)) return r;
      if (Number.isNaN(r)) return l;
      if (def.side === 'min') return Math.min(l, r);
      if (def.side === 'max') return Math.max(l, r);
      return (l + r) / 2;
    }
    const side = this.selectors.get(def.id)!.select(lm, def.points);
    return measureAngleOnSide(def, lm, side, aspect, this.minVis);
  }

  reset(): void {
    this.selectors.forEach((s) => s.reset());
    this.stance?.reset();
    this.stanceSide = null;
  }
}

/**
 * Rough camera view from the body itself: shoulder width relative to torso
 * length is large when facing the camera and small when side-on.
 */
export function estimateView(
  lm: readonly Landmark[],
  aspect: number,
  minVis: number
): CameraView | null {
  const ls = resolvePoint(lm, 'left_shoulder', 'left', aspect);
  const rs = resolvePoint(lm, 'right_shoulder', 'left', aspect);
  const ms = resolvePoint(lm, 'mid_shoulder', 'left', aspect);
  const mh = resolvePoint(lm, 'mid_hip', 'left', aspect);
  if (!ls || !rs || !ms || !mh) return null;
  if (Math.min(ls.v, rs.v, mh.v) < minVis) return null;
  const torso = distance(ms, mh);
  if (torso === 0) return null;
  const ratio = distance(ls, rs) / torso;
  if (ratio > 0.45) return 'front';
  if (ratio < 0.3) return 'side';
  return null;
}

/**
 * Direction the person faces along x (+1 = towards larger x), from toes vs
 * heels, falling back to nose vs shoulders. 0 when unknown.
 */
export function facingDirection(
  lm: readonly Landmark[],
  side: Side,
  minVis: number
): number {
  const toe = resolvePoint(lm, 'foot_index', side);
  const heel = resolvePoint(lm, 'heel', side);
  if (toe && heel && toe.v >= minVis && heel.v >= minVis) {
    const dx = toe.x - heel.x;
    if (Math.abs(dx) > 0.005) return Math.sign(dx);
  }
  const nose = resolvePoint(lm, 'nose', side);
  const sh = resolvePoint(lm, 'mid_shoulder', side);
  if (nose && sh && nose.v >= minVis && sh.v >= minVis) {
    const dx = nose.x - sh.x;
    if (Math.abs(dx) > 0.005) return Math.sign(dx);
  }
  return 0;
}
