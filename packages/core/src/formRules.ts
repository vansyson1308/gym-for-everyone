import type {
  AngleDef,
  CameraView,
  FormRule,
  RelativeOffsetRule,
  Severity,
} from './exercise';
import { distance, lineDeviation } from './geometry';
import { isSideless, resolvePoint, type Point, type Side } from './joints';
import {
  facingDirection,
  measureAngleOnSide,
  SideSelector,
  type AngleValues,
} from './measures';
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

/**
 * Result of one rule on one frame; `null` when it could not be measured.
 * `directional` (line rules): the deviation in degrees, positive towards the
 * rule's `direction` and negative the other way (ADR-0024).
 */
export type RuleReading = {
  violating: boolean;
  value: number;
  directional?: number;
} | null;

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

  private read(rule: FormRule, ctx: RuleContext): RuleReading {
    switch (rule.type) {
      case 'angleRange': {
        const value = ctx.angles[rule.angle];
        if (value === undefined || Number.isNaN(value)) return null;
        return { violating: !inRange(value, rule.min, rule.max), value };
      }
      case 'lineDeviation': {
        const side = this.sideFor(rule, ctx, rule.points);
        const pts = sidePoints(ctx, rule.points, side);
        if (!pts) return null;
        const dev = lineDeviation(pts[0]!, pts[1]!, pts[2]!);
        if (Number.isNaN(dev.deg)) return null;
        const dir = rule.direction ?? 'any';
        const sideOk =
          dir === 'any' ||
          (dir === 'below' && dev.signed > 0) ||
          (dir === 'above' && dev.signed < 0);
        return {
          violating: sideOk && dev.deg > rule.maxDeg,
          value: dev.deg,
          directional: sideOk ? dev.deg : -dev.deg,
        };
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
  private readonly active = new Set<string>();
  private readonly lastAnnounced = new Map<string, number>();
  private readonly byId: Map<string, FormRule>;
  private readonly minMs = new Map<string, number>();

  constructor(
    rules: readonly FormRule[],
    angleDefs: ReadonlyMap<string, AngleDef> = new Map(),
    sideMinMs: number = SIDE_FAULT_MIN_MS
  ) {
    this.byId = new Map(rules.map((r) => [r.id, r]));
    for (const r of rules) {
      this.minMs.set(r.id, faultMinDurationMs(r, angleDefs, sideMinMs));
    }
  }

  get activeIds(): ReadonlySet<string> {
    return this.active;
  }

  update(readings: Map<string, RuleReading>, t: number): FaultOnset[] {
    const onsets: FaultOnset[] = [];
    for (const [id, rule] of this.byId) {
      const r = readings.get(id);
      if (!r || !r.violating) {
        this.since.delete(id);
        this.active.delete(id);
        continue;
      }
      if (!this.since.has(id)) this.since.set(id, t);
      if (this.active.has(id)) continue;
      if (t - this.since.get(id)! < this.minMs.get(id)!) continue;
      this.active.add(id);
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
    this.active.clear();
  }

  reset(): void {
    this.clearActive();
    this.lastAnnounced.clear();
  }
}

/**
 * ADR-0024: how the line rules (`lineDeviation`) of a rep exercise with a
 * counter are judged. `frame`: every frame, like the other rules. `rep`: once
 * per counted cycle, on the median of the rule's directional reading over
 * the rep (from the previous cycle end, at most REP_LEAD_MS before the
 * cycle started, to its end); the fault starts after `consecutive` reps in a
 * row exceed `maxDeg` and stops at the first rep that does not.
 */
export type LineFaultMode = { mode: 'frame' } | { mode: 'rep'; consecutive: number };

/** Top rest before a rep that belongs to it (ADR-0024). */
export const REP_LEAD_MS = 1000;

/** Rules judged once per rep under `mode`. */
export function repJudgedRules(
  rules: readonly FormRule[],
  hasCounter: boolean,
  mode: LineFaultMode
): FormRule[] {
  if (!hasCounter || mode.mode !== 'rep') return [];
  return rules.filter((r) => r.type === 'lineDeviation');
}

/** Median of a non-empty list. */
function medianOf(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Per-rep judgement of line rules (ADR-0024). */
export class RepRuleJudge {
  private readonly samples = new Map<string, Array<{ t: number; v: number }>>();
  private readonly streak = new Map<string, number>();
  private readonly tracker: FaultTracker;
  private lastEnd: number | null = null;

  constructor(
    private readonly rules: readonly FormRule[],
    private readonly consecutive: number,
    /** Diagnosis only (tools): the value of every judged rep. */
    private readonly onRep?: (ruleId: string, value: number, t: number) => void
  ) {
    // The rep itself is the duration: no extra persistence before onset.
    this.tracker = new FaultTracker(
      rules.map((r) => ({ ...r, minDurationMs: 0 })),
      new Map(),
      0
    );
    for (const r of rules) this.samples.set(r.id, []);
  }

  get activeIds(): ReadonlySet<string> {
    return this.tracker.activeIds;
  }

  /** Readings of one live frame. */
  add(t: number, readings: Map<string, RuleReading>): void {
    for (const [id, list] of this.samples) {
      const r = readings.get(id);
      if (r && r.directional !== undefined && Number.isFinite(r.directional)) {
        list.push({ t, v: r.directional });
      }
      // Keep about two long reps.
      while (list.length && t - list[0]!.t > 20000) list.shift();
    }
  }

  /**
   * Judges the rep that just ended. Returns the onsets to report and the
   * rules (active after this rep) the rep's record should carry.
   */
  judge(
    startT: number,
    endT: number,
    t: number
  ): { onsets: FaultOnset[]; recordFaults: FormRule[] } {
    const from = Math.max(this.lastEnd ?? -Infinity, startT - REP_LEAD_MS);
    this.lastEnd = endT;
    const readings = new Map<string, RuleReading>();
    const violated = new Set<string>();
    for (const rule of this.rules) {
      const list = this.samples.get(rule.id)!;
      const xs = list.filter((s) => s.t >= from && s.t <= endT).map((s) => s.v);
      if (!xs.length) {
        this.streak.set(rule.id, 0);
        continue;
      }
      const value = medianOf(xs);
      this.onRep?.(rule.id, value, endT);
      const max = (rule as { maxDeg: number }).maxDeg;
      const bad = value > max;
      const n = bad ? (this.streak.get(rule.id) ?? 0) + 1 : 0;
      this.streak.set(rule.id, n);
      if (bad) violated.add(rule.id);
      readings.set(rule.id, {
        violating: n >= this.consecutive,
        value: Math.abs(value),
      });
    }
    const onsets = this.tracker.update(readings, t);
    const recordFaults = this.rules.filter(
      (r) => violated.has(r.id) && this.tracker.activeIds.has(r.id)
    );
    return { onsets, recordFaults };
  }

  /** Posture lost or the rep abandoned: nothing carries over. */
  clearActive(): void {
    this.tracker.clearActive();
    this.streak.clear();
    this.lastEnd = null;
    for (const list of this.samples.values()) list.length = 0;
  }

  reset(): void {
    this.clearActive();
    this.tracker.reset();
  }
}
