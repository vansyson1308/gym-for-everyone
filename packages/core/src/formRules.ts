import type {
  AngleDef,
  CameraView,
  FormRule,
  LineDeviationRule,
  RelativeOffsetRule,
  Severity,
} from './exercise';
import { distance, jointAngle, lineDeviation } from './geometry';
import {
  isSideless,
  resolvePoint,
  type JointRef,
  type Point,
  type Side,
} from './joints';
import {
  facingDirection,
  measureAngleOnSide,
  SideSelector,
  type AngleValues,
} from './measures';
import { breaks } from './phases';
import type { Landmark } from './pose';

export type RuleContext = {
  t: number;
  lm: readonly Landmark[];
  aspect: number;
  angles: AngleValues;
  angleDefs: ReadonlyMap<string, AngleDef>;
  /** Last accepted (debounced) phase. */
  phase: string | null;
  /** Phase whose conditions this frame's angles meet (null between zones). */
  observedPhase?: string | null;
  view: CameraView | null;
  minVisibility: number;
  /**
   * The person is still in the rest pose (counter v2): rules with
   * `baseline: "rest"` take their personal baseline now (ADR-0004 §5).
   */
  atRest?: boolean;
};

/** Result of one rule on one frame; `null` when it could not be measured. */
export type RuleReading = { violating: boolean; value: number } | null;

function inRange(value: number, min?: number, max?: number): boolean {
  if (min !== undefined && value < min) return false;
  if (max !== undefined && value > max) return false;
  return true;
}

function sidePoints(
  ctx: RuleContext,
  refs: readonly string[],
  side: Side
): Point[] | null {
  const pts: Point[] = [];
  for (const ref of refs) {
    const p = resolvePoint(ctx.lm, ref, side, ctx.aspect);
    if (!p || p.v < ctx.minVisibility) return null;
    pts.push(p);
  }
  return pts;
}

function normalizer(
  ctx: RuleContext,
  kind: 'torso' | 'shoulderWidth' | 'hipWidth' | 'none'
): number | null {
  if (kind === 'none') return 1;
  const pair: [string, string] =
    kind === 'torso'
      ? ['mid_shoulder', 'mid_hip']
      : kind === 'shoulderWidth'
        ? ['left_shoulder', 'right_shoulder']
        : ['left_hip', 'right_hip'];
  const pts = sidePoints(ctx, pair, 'left');
  if (!pts) return null;
  const d = distance(pts[0]!, pts[1]!);
  return d > 0 ? d : null;
}

function readRelativeOffset(
  rule: RelativeOffsetRule,
  ctx: RuleContext,
  side: Side
): RuleReading {
  let value: number;
  if (rule.measure === 'distanceRatio') {
    const num = sidePoints(ctx, rule.numerator, side);
    const den = sidePoints(ctx, rule.denominator, side);
    if (!num || !den) return null;
    const d = distance(den[0]!, den[1]!);
    if (d === 0) return null;
    value = distance(num[0]!, num[1]!) / d;
  } else {
    const pts = sidePoints(ctx, [rule.from, rule.to], side);
    if (!pts) return null;
    const scale = normalizer(ctx, rule.normalizeBy ?? 'torso');
    if (scale === null) return null;
    const [from, to] = pts as [Point, Point];
    let delta: number;
    if (rule.axis === 'y') {
      delta = to.y - from.y;
    } else {
      delta = to.x - from.x;
      if (rule.axis === 'forward') {
        const dir = facingDirection(ctx.lm, side, ctx.minVisibility);
        if (dir === 0) return null;
        delta *= dir;
      }
    }
    value = delta / scale;
  }
  return { violating: !inRange(value, rule.min, rule.max), value };
}

/** A line bent by more than `maxDeg` on the side that the rule is about. */
function beyond(
  rule: LineDeviationRule,
  dev: { deg: number; signed: number },
  maxDeg: number
): boolean {
  const dir = rule.direction ?? 'any';
  const sideOk =
    dir === 'any' ||
    (dir === 'below' && dev.signed > 0) ||
    (dir === 'above' && dev.signed < 0);
  return sideOk && dev.deg > maxDeg;
}

/** The points a line rule needs: its three, and the joint that may bend. */
export const ruleLine = (rule: LineDeviationRule): readonly JointRef[] =>
  rule.bentAt ? [...rule.points, rule.bentAt.joint] : rule.points;

/** Raw relative-offset value, without bounds or baseline. */
function relativeOffsetValue(
  rule: RelativeOffsetRule,
  ctx: RuleContext,
  side: Side
): number | null {
  const r = readRelativeOffset(
    { ...rule, min: undefined, max: undefined },
    ctx,
    side
  );
  return r ? r.value : null;
}

function offsetRefs(rule: RelativeOffsetRule): string[] {
  return rule.measure === 'distanceRatio'
    ? [...rule.numerator, ...rule.denominator]
    : [rule.from, rule.to];
}

/** Evaluates rules frame by frame; keeps per-rule side and velocity state. */
export class RuleEvaluator {
  private readonly selectors = new Map<string, SideSelector>();
  private readonly prevAngle = new Map<string, { v: number; t: number }>();
  private readonly speed = new Map<string, number>();
  /** Personal rest-pose values for `baseline: "rest"` rules. */
  private readonly baselines = new Map<string, number>();

  constructor(private readonly rules: readonly FormRule[]) {
    for (const rule of rules) {
      const choice = 'side' in rule && rule.side ? rule.side : 'best';
      this.selectors.set(rule.id, new SideSelector(choice));
    }
  }

  /** Readings for every rule that applies in the current phase/view. */
  evaluate(ctx: RuleContext): Map<string, RuleReading> {
    const out = new Map<string, RuleReading>();
    for (const rule of this.rules) {
      // Velocity state must follow every frame, even outside its phases.
      const reading =
        rule.type === 'velocity'
          ? this.readVelocity(rule.id, rule.angle, rule.maxDegPerSec, ctx)
          : null;
      if (rule.type === 'relativeOffset' && rule.baseline === 'rest') {
        this.takeBaseline(rule, ctx);
      }
      const phase = rule.inZone ? (ctx.observedPhase ?? null) : ctx.phase;
      if (rule.phases && (!phase || !rule.phases.includes(phase))) {
        continue;
      }
      if (rule.view && ctx.view !== rule.view) continue;
      // Measured to be outside: the fault is over, not merely unseen. A
      // line rule may name the joint the body rests on then, and is read on.
      if (rule.when?.some((c) => breaks(c, ctx.angles))) {
        out.set(
          rule.id,
          rule.type === 'lineDeviation' && rule.restsAt
            ? this.readResting(rule, ctx)
            : { violating: false, value: Number.NaN }
        );
        continue;
      }
      out.set(
        rule.id,
        rule.type === 'velocity' ? reading : this.read(rule, ctx)
      );
    }
    return out;
  }

  private takeBaseline(rule: RelativeOffsetRule, ctx: RuleContext): void {
    if (!ctx.atRest) return;
    const side = this.sideFor(rule, ctx, offsetRefs(rule));
    const raw = relativeOffsetValue(rule, ctx, side);
    if (raw === null) return;
    const prev = this.baselines.get(rule.id);
    // Light averaging: one noisy frame should not move the baseline much.
    this.baselines.set(
      rule.id,
      prev === undefined ? raw : 0.8 * prev + 0.2 * raw
    );
  }

  private sideFor(rule: FormRule, ctx: RuleContext, refs: string[]): Side {
    return this.selectors.get(rule.id)!.select(ctx.lm, refs);
  }

  /**
   * A line rule whose `when` is broken, with the joint of `restsAt` down
   * (see LineDeviationRule.restsAt): a line that is straight to that joint
   * is the easier form held on it, and anything else is the rule's own line.
   */
  private readResting(rule: LineDeviationRule, ctx: RuleContext): RuleReading {
    const rest = rule.restsAt!;
    if (rest.phases && (!ctx.phase || !rest.phases.includes(ctx.phase))) {
      return null;
    }
    // The alternate side may be the only one with the resting joint visible.
    // Select using every required point, just as for bentAt in ruleLine.
    const refs = [...rule.points, rest.joint];
    const side = this.sideFor(rule, ctx, refs);
    const pts = sidePoints(ctx, refs, side);
    if (!pts) return null;
    const [a, mid, far, joint] = pts as [Point, Point, Point, Point];
    const toJoint = lineDeviation(a, mid, joint);
    if (Number.isNaN(toJoint.deg)) return null;
    if (!beyond(rule, toJoint, rest.straightDeg)) {
      return { violating: false, value: toJoint.deg };
    }
    const dev = lineDeviation(a, mid, far);
    if (Number.isNaN(dev.deg)) return null;
    return { violating: beyond(rule, dev, rule.maxDeg), value: dev.deg };
  }

  private read(rule: FormRule, ctx: RuleContext): RuleReading {
    switch (rule.type) {
      case 'angleRange': {
        const value = ctx.angles[rule.angle];
        if (value === undefined || Number.isNaN(value)) return null;
        return { violating: !inRange(value, rule.min, rule.max), value };
      }
      case 'lineDeviation': {
        const side = this.sideFor(rule, ctx, rule.points);
        const pts = sidePoints(ctx, ruleLine(rule), side);
        if (!pts) return null;
        const [a, mid, far, joint] = pts as [Point, Point, Point, Point?];
        const bent =
          joint !== undefined &&
          180 - jointAngle(mid, joint, far) > rule.bentAt!.overDeg;
        const dev = lineDeviation(a, mid, bent ? joint : far);
        if (Number.isNaN(dev.deg)) return null;
        return { violating: beyond(rule, dev, rule.maxDeg), value: dev.deg };
      }
      case 'relativeOffset': {
        const side = this.sideFor(rule, ctx, offsetRefs(rule));
        if (rule.baseline !== 'rest') {
          return readRelativeOffset(rule, ctx, side);
        }
        // Off until the person's own rest value is known.
        const base = this.baselines.get(rule.id);
        const raw = relativeOffsetValue(rule, ctx, side);
        if (base === undefined || raw === null) return null;
        const value = raw - base;
        return { violating: !inRange(value, rule.min, rule.max), value };
      }
      case 'symmetryDiff': {
        const def = ctx.angleDefs.get(rule.angle);
        if (!def) return null;
        const l = measureAngleOnSide(
          def,
          ctx.lm,
          'left',
          ctx.aspect,
          ctx.minVisibility
        );
        const r = measureAngleOnSide(
          def,
          ctx.lm,
          'right',
          ctx.aspect,
          ctx.minVisibility
        );
        if (Number.isNaN(l) || Number.isNaN(r)) return null;
        const diff = Math.abs(l - r);
        return { violating: diff > rule.maxDiffDeg, value: diff };
      }
      case 'landmarkMissing': {
        const side = this.sideFor(rule, ctx, rule.landmarks);
        const t = rule.minVisibility ?? ctx.minVisibility;
        let lowest = 1;
        for (const ref of rule.landmarks) {
          const p = resolvePoint(ctx.lm, ref, side);
          lowest = Math.min(lowest, p ? p.v : 0);
        }
        return { violating: lowest < t, value: lowest };
      }
      case 'velocity':
        return null;
    }
  }

  private readVelocity(
    id: string,
    angle: string,
    max: number,
    ctx: RuleContext
  ): RuleReading {
    const value = ctx.angles[angle];
    if (value === undefined || Number.isNaN(value)) {
      this.prevAngle.delete(id);
      return null;
    }
    const prev = this.prevAngle.get(id);
    this.prevAngle.set(id, { v: value, t: ctx.t });
    if (!prev || ctx.t <= prev.t) return null;
    const raw = Math.abs(value - prev.v) / ((ctx.t - prev.t) / 1000);
    // Light smoothing so a single noisy frame does not trip the rule.
    const s = this.speed.get(id);
    const speed = s === undefined ? raw : 0.5 * raw + 0.5 * s;
    this.speed.set(id, speed);
    return { violating: speed > max, value: speed };
  }

  reset(): void {
    this.selectors.forEach((s) => s.reset());
    this.prevAngle.clear();
    this.speed.clear();
    this.baselines.clear();
  }
}

export type FaultOnset = {
  ruleId: string;
  severity: Severity;
  cueConcept: string;
  value: number;
  /** False when inside the cooldown: counted in the rep, not announced. */
  announce: boolean;
};

/**
 * Smallest duration of a side-specific fault (ADR-0018): a typical episode of
 * a detector swapping left and right, measured on dev (D_swap). A fault read
 * on one chosen side must last longer than that before it starts.
 */
export const SIDE_FAULT_MIN_MS = 100;

/**
 * True for a rule that reads sideless points on one chosen side (ADR-0018):
 * `lineDeviation`, `relativeOffset` with sideless points, and `angleRange` on
 * a measure taken on the best side. A left/right swap can move such a rule's
 * value for a few frames although the person did not move.
 */
export function isSideSpecific(
  rule: FormRule,
  angleDefs: ReadonlyMap<string, AngleDef>
): boolean {
  switch (rule.type) {
    case 'lineDeviation':
      return rule.points.some(isSideless);
    case 'relativeOffset':
      return offsetRefs(rule).some(isSideless);
    case 'angleRange': {
      const def = angleDefs.get(rule.angle);
      return (
        !!def && (def.side ?? 'best') === 'best' && def.points.some(isSideless)
      );
    }
    default:
      return false;
  }
}

/** Smallest duration before a rule's fault starts (ms). */
export function faultMinDurationMs(
  rule: FormRule,
  angleDefs: ReadonlyMap<string, AngleDef>,
  sideMinMs: number = SIDE_FAULT_MIN_MS
): number {
  const own = rule.minDurationMs ?? 200;
  return isSideSpecific(rule, angleDefs) ? Math.max(own, sideMinMs) : own;
}

/**
 * Turns per-frame readings into faults: a violation must persist for
 * `minDurationMs` (side-specific rules: at least `SIDE_FAULT_MIN_MS`);
 * announcements are rate-limited by `cooldownMs`.
 */
export class FaultTracker {
  private readonly since = new Map<string, number>();
  /** Active faults with their latest measured value. */
  private readonly active = new Map<string, number>();
  private readonly lastAnnounced = new Map<string, number>();
  private readonly byId: Map<string, FormRule>;
  private readonly minMs = new Map<string, number>();
  /** When each fault was last measured to be there. */
  private readonly seenAt = new Map<string, number>();

  constructor(
    rules: readonly FormRule[],
    angleDefs: ReadonlyMap<string, AngleDef> = new Map(),
    sideMinMs: number = SIDE_FAULT_MIN_MS,
    /**
     * A fault that was there before frames nobody could measure is still
     * there for this long (holds, R23): else a foot that flickers in single
     * pictures starts its time anew again and again.
     */
    private readonly unseenMs = 0
  ) {
    this.byId = new Map(rules.map((r) => [r.id, r]));
    for (const r of rules) {
      this.minMs.set(r.id, faultMinDurationMs(r, angleDefs, sideMinMs));
    }
  }

  get activeIds(): ReadonlySet<string> {
    return new Set(this.active.keys());
  }

  get activeValues(): ReadonlyMap<string, number> {
    return this.active;
  }

  update(readings: Map<string, RuleReading>, t: number): FaultOnset[] {
    const onsets: FaultOnset[] = [];
    for (const [id, rule] of this.byId) {
      const r = readings.get(id);
      const seen = this.seenAt.get(id);
      if (!r && seen !== undefined && t - seen < this.unseenMs) continue;
      if (!r || !r.violating) {
        this.seenAt.delete(id);
        this.since.delete(id);
        this.active.delete(id);
        continue;
      }
      this.seenAt.set(id, t);
      if (!this.since.has(id)) this.since.set(id, t);
      if (this.active.has(id)) {
        this.active.set(id, r.value);
        continue;
      }
      if (t - this.since.get(id)! < this.minMs.get(id)!) continue;
      this.active.set(id, r.value);
      const last = this.lastAnnounced.get(id);
      const announce =
        rule.speak !== false &&
        (last === undefined || t - last >= (rule.cooldownMs ?? 3000));
      if (announce) this.lastAnnounced.set(id, t);
      onsets.push({
        ruleId: id,
        severity: rule.severity,
        cueConcept: rule.cueConcept,
        value: r.value,
        announce,
      });
    }
    return onsets;
  }

  /** Clears active faults (posture lost); keeps cooldowns. */
  clearActive(): void {
    this.since.clear();
    this.seenAt.clear();
    this.active.clear();
  }

  reset(): void {
    this.clearActive();
    this.lastAnnounced.clear();
  }
}
