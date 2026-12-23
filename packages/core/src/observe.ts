/**
 * What the camera could really see of each repetition (R21, ADR-0033).
 *
 * The engine counts and measures; this module only watches the same frames
 * and says, for every thing the app might comment on (the depth, each form
 * rule), whether the joints it needs were in view long enough. It never
 * changes a count: `counter.ts` and the engine do not know it exists.
 *
 * "No fault seen" and "not seen" are different facts. A repetition is only
 * commented on when everything its camera view should show was seen.
 */
import type { EngineSnapshot } from './engine';
import type { CameraView, ExerciseDef, FormRule } from './exercise';
import { ruleLine } from './formRules';
import { isSideless, resolvePoint, type JointRef, type Side } from './joints';
import { LM, type Landmark } from './pose';

export type ObservationState =
  /** Everything this view should show is seen. */
  | 'observable'
  /** Some of it is not seen well enough. */
  | 'partial'
  /** The person is seen, the joints that matter are not. */
  | 'unobservable'
  /** This camera angle cannot show it. */
  | 'unsupportedView'
  /** No person in the picture. */
  | 'trackingLost'
  /** The pictures came too far apart to say what happened between them. */
  | 'tooSlow'
  /** The figure jumped, or has only just come back: wait a moment. */
  | 'recalibrating';

export type BodyArea =
  'feet' | 'ankles' | 'knees' | 'hips' | 'shoulders' | 'arms' | 'head';

/** One thing the app can comment on, and the joints it needs. */
export type Aspect = {
  /** `rom` or the form rule's id. */
  id: string;
  points: readonly JointRef[];
  /** Seen from this view only; null = every view the exercise allows. */
  view: CameraView | null;
  /** Judged in these phases only; null = the whole repetition. */
  phases: readonly string[] | null;
  /** The rule needs both sides of the body, not the better one. */
  bothSides: boolean;
  /** The coach may say it; otherwise it is measured, on trial, and silent. */
  spoken: boolean;
};

/** Chosen before any measurement: seen for this share of the time it needs. */
export const SEEN_ENOUGH = 0.8;
/** Below this share it counts as not seen at all. */
export const SEEN_SOME = 0.3;
/** A longer gap between two frames is time nobody watched, ms. */
export const MAX_FRAME_GAP_MS = 250;
/** The live state looks back this far, ms. */
export const LIVE_WINDOW_MS = 1200;
/** After a jump or a return, nothing is judged for this long, ms. */
export const SETTLE_MS = 700;
/**
 * The trunk moving more than this many of its own lengths between two
 * frames in a row is another body or a tracking error: a person who jumps
 * at 3 m/s moves about a fifth of a trunk in 1/30 s.
 */
export const JUMP_TORSOS = 0.6;
/** Frames kept, ms: longer than any hold (120 s) or rep confirmed late. */
const KEEP_MS = 180_000;

const rulePoints = (rule: FormRule, def: ExerciseDef): readonly JointRef[] => {
  switch (rule.type) {
    case 'lineDeviation':
      return ruleLine(rule);
    case 'relativeOffset': {
      const own =
        rule.measure === 'distanceRatio'
          ? [...rule.numerator, ...rule.denominator]
          : [rule.from, rule.to];
      if (rule.measure === 'distanceRatio') return own;
      return (rule.normalizeBy ?? 'torso') === 'torso'
        ? [...own, 'shoulder', 'hip']
        : own;
    }
    case 'landmarkMissing':
      return [];
    default:
      return def.angles.find((a) => a.id === rule.angle)?.points ?? [];
  }
};

/** The aspects of an exercise: its range of motion and its form rules. */
export function aspectsOf(def: ExerciseDef): Aspect[] {
  const out: Aspect[] = [];
  const rom = def.rom && def.angles.find((a) => a.id === def.rom!.angle);
  if (rom)
    out.push({
      id: 'rom',
      points: rom.points,
      // A joint angle in the picture is only right seen from the exercise's
      // own view; the other views it is counted from foreshorten it.
      view: def.camera.altViews?.length ? def.camera.view : null,
      phases: null,
      bothSides: false,
      spoken: true,
    });
  for (const r of def.formRules) {
    const points = rulePoints(r, def);
    if (points.length === 0) continue;
    out.push({
      id: r.id,
      points,
      view: r.view ?? null,
      phases: r.phases ?? null,
      bothSides: r.type === 'symmetryDiff',
      spoken: r.speak !== false && r.severity !== 'info',
    });
  }
  return out;
}

const AREA: Readonly<Record<string, BodyArea>> = {
  heel: 'feet',
  foot_index: 'feet',
  ankle: 'ankles',
  knee: 'knees',
  hip: 'hips',
  shoulder: 'shoulders',
  elbow: 'arms',
  wrist: 'arms',
  index: 'arms',
  pinky: 'arms',
  thumb: 'arms',
};

export function areaOf(ref: JointRef): BodyArea {
  const base = ref.replace(/^(left|right|mid|stance|high)_/, '');
  return AREA[base] ?? 'head';
}

/** A point is seen: sure enough, and inside the picture. */
function seen(lm: readonly Landmark[], ref: JointRef, side: Side, min: number) {
  const p = resolvePoint(lm, ref, side);
  return !!p && p.v >= min && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}

/** The areas of an aspect that this frame does not show (empty: all seen). */
export function missingAreas(
  a: Pick<Aspect, 'points' | 'bothSides'>,
  lm: readonly Landmark[],
  minVis: number
): BodyArea[] {
  const on = (side: Side) =>
    a.points.filter((r) => !seen(lm, r, side, minVis)).map(areaOf);
  const left = on('left');
  const right = on('right');
  if (a.bothSides) return [...new Set([...left, ...right])];
  // The rules read the side seen best; without sideless points both agree.
  const best =
    !a.points.some(isSideless) || left.length <= right.length ? left : right;
  return [...new Set(best)];
}

type Row = {
  t: number;
  /** Time this row stands for, ms (0 after a gap). */
  dt: number;
  /** Time before it that nobody watched, ms. */
  gap: number;
  phase: string | null;
  view: CameraView | null;
  person: boolean;
  /** Seen in this frame and in the one before it, however long ago. */
  stayed: boolean;
  settling: boolean;
  /** Per aspect: the areas not seen (null = no person). */
  missing: (readonly BodyArea[])[] | null;
};

export type AspectObservation = {
  id: string;
  state: ObservationState;
  /** Share of the time it needed that it was seen, 0..1. */
  share: number;
  /** The area missing most of the time, when not observable. */
  missing: BodyArea | null;
  /** False: another camera view shows this one, so it is not held against. */
  here: boolean;
};

export type RepObservation = {
  aspects: AspectObservation[];
  /**
   * Everything this view should show was seen, and at least one thing the
   * coach comments on is among it: the rep can be judged.
   */
  assessable: boolean;
  /** Why not: the area missing longest, or the state of the whole picture. */
  missing: BodyArea | null;
  reason: ObservationState;
};

export class ObservationTracker {
  readonly aspects: readonly Aspect[];
  private readonly minVis: number;
  private rows: Row[] = [];
  private trunk: { t: number; x: number; y: number; size: number } | null =
    null;
  private settleUntil = -Infinity;
  private jumpCount = 0;
  private readonly mainView: CameraView;

  constructor(def: ExerciseDef) {
    this.aspects = aspectsOf(def);
    this.mainView = def.camera.view;
    this.minVis = def.postureGate.minVisibility;
  }

  /** Times the figure jumped to another place (another person, an error). */
  get jumps(): number {
    return this.jumpCount;
  }

  /** The trunk jumped since the last frame: not the same movement. */
  private jumped(t: number, lm: readonly Landmark[], aspect: number): boolean {
    const s = resolvePoint(lm, 'mid_shoulder', 'left', aspect);
    const h = resolvePoint(lm, 'mid_hip', 'left', aspect);
    if (!s || !h || Math.min(s.v, h.v) < this.minVis) return false;
    const now = {
      t,
      x: (s.x + h.x) / 2,
      y: (s.y + h.y) / 2,
      size: Math.hypot(s.x - h.x, s.y - h.y),
    };
    const was = this.trunk;
    this.trunk = now;
    if (!was || t - was.t > MAX_FRAME_GAP_MS || !(was.size > 0)) return false;
    // Allowed travel grows with the time between the frames.
    const allowed = JUMP_TORSOS * was.size * Math.max(1, (t - was.t) / 66);
    return Math.hypot(now.x - was.x, now.y - was.y) > allowed;
  }

  update(
    t: number,
    lm: readonly Landmark[] | null,
    snapshot: Pick<EngineSnapshot, 'phase' | 'view'>,
    aspect = 1
  ): void {
    const last = this.rows[this.rows.length - 1];
    const step = last ? Math.max(0, t - last.t) : 0;
    const person =
      !!lm &&
      [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.LEFT_HIP, LM.RIGHT_HIP].some(
        (i) => (lm[i]?.v ?? 0) >= this.minVis
      );
    if (person) {
      const back = last !== undefined && !last.person;
      const jump = this.jumped(t, lm!, aspect);
      if (jump) this.jumpCount++;
      if (back || jump) this.settleUntil = t + SETTLE_MS;
    } else this.trunk = null;
    this.rows.push({
      t,
      dt: step <= MAX_FRAME_GAP_MS ? step : 0,
      gap: step <= MAX_FRAME_GAP_MS ? 0 : step,
      phase: snapshot.phase,
      view: snapshot.view,
      person,
      stayed: person && last?.person === true,
      settling: person && t < this.settleUntil,
      missing: person
        ? this.aspects.map((a) => missingAreas(a, lm!, this.minVis))
        : null,
    });
    if (this.rows[0]!.t < t - 2 * KEEP_MS)
      this.rows = this.rows.filter((r) => r.t >= t - KEEP_MS);
  }

  /**
   * What was seen from `from` to `to` (a repetition, a set). With `anyPhase`
   * the joints of every aspect are looked for all the time, not only in the
   * phases its rule reads: feet out of the picture are worth saying while
   * the person still stands.
   */
  observe(from: number, to: number, anyPhase = false): RepObservation {
    let i0 = this.rows.length;
    while (i0 > 0 && this.rows[i0 - 1]!.t > from) i0--;
    const rows = this.rows.slice(i0).filter((r) => r.t <= to);
    const view = this.settledView(rows);
    const aspects = this.aspects.map((a, i): AspectObservation => {
      let need = 0;
      let got = 0;
      let off = 0;
      let lost = 0;
      let slow = 0;
      let settling = 0;
      const miss = new Map<BodyArea, number>();
      for (const r of rows) {
        need += r.gap;
        if (r.stayed) slow += r.gap;
        else lost += r.gap;
        if (
          !anyPhase &&
          a.phases &&
          r.phase !== null &&
          !a.phases.includes(r.phase)
        )
          continue;
        need += r.dt;
        if (!r.person) lost += r.dt;
        else if (r.settling) settling += r.dt;
        else if (a.view !== null && r.view !== a.view) off += r.dt;
        else {
          const areas = r.missing![i]!;
          if (areas.length === 0) got += r.dt;
          for (const m of areas) miss.set(m, (miss.get(m) ?? 0) + r.dt);
        }
      }
      const share = need > 0 ? got / need : 0;
      const missing =
        [...miss.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
      const here = a.view === null || a.view === view;
      let state: ObservationState = 'observable';
      if (!here) state = 'unsupportedView';
      else if (share < SEEN_ENOUGH) {
        const hidden = need - got - off - lost - slow - settling;
        const worst = Math.max(off, lost, slow, settling, hidden);
        if (need === 0 || worst === lost) state = 'trackingLost';
        else if (worst === slow) state = 'tooSlow';
        else if (worst === off) state = 'unsupportedView';
        else if (worst === settling) state = 'recalibrating';
        else state = share >= SEEN_SOME ? 'partial' : 'unobservable';
      }
      return {
        id: a.id,
        state,
        share,
        missing: state === 'observable' || !here ? null : missing,
        here,
      };
    });
    return summarize(aspects, this.aspects);
  }

  /**
   * The view these frames were taken from: the one estimated for the longest
   * time, or the one the exercise asks for while it is not known. An
   * estimate that wavers must not excuse the rules of either view.
   */
  private settledView(rows: readonly Row[]): CameraView {
    const ms = new Map<CameraView, number>();
    for (const r of rows)
      if (r.view !== null) ms.set(r.view, (ms.get(r.view) ?? 0) + r.dt);
    let best: CameraView | null = null;
    for (const [v, n] of ms) if (best === null || n > ms.get(best)!) best = v;
    return best ?? this.mainView;
  }

  /**
   * What the camera sees now, over the last moments; null before there is
   * enough to say.
   */
  live(): RepObservation | null {
    const last = this.rows[this.rows.length - 1];
    if (!last) return null;
    const from = last.t - LIVE_WINDOW_MS;
    if (this.rows[0]!.t > from) return null;
    if (last.settling)
      return {
        aspects: [],
        assessable: false,
        missing: null,
        reason: 'recalibrating',
      };
    return this.observe(from, last.t, true);
  }

  reset(): void {
    this.rows = [];
    this.trunk = null;
    this.settleUntil = -Infinity;
    this.jumpCount = 0;
  }
}

/**
 * Aspects that belong to another camera view do not count against the rep:
 * the app says about them, once, that this view cannot show them. Those of
 * the view the rep was taken from do, also when that view was lost.
 */
function summarize(
  aspects: AspectObservation[],
  about: readonly Aspect[]
): RepObservation {
  const here = aspects.filter((a) => a.here);
  const bad = here
    .filter((a) => a.state !== 'observable')
    .sort((a, b) => a.share - b.share);
  const mute = about.some((a) => a.spoken)
    ? !about.some((a, i) => a.spoken && aspects[i]!.here)
    : here.length === 0;
  if (mute)
    return {
      aspects,
      assessable: false,
      missing: null,
      reason: 'unsupportedView',
    };
  const worst = bad[0];
  return {
    aspects,
    assessable: !worst,
    missing: worst?.missing ?? null,
    reason: worst?.state ?? 'observable',
  };
}

export type AspectCapability = {
  id: string;
  /** Views this aspect can be judged from. */
  views: readonly CameraView[];
  /** The coach may say it; otherwise it is measured, on trial, and silent. */
  spoken: boolean;
};

/** What the camera can judge for an exercise, for the screen that says so. */
export function capabilities(def: ExerciseDef): AspectCapability[] {
  const allowed = [def.camera.view, ...(def.camera.altViews ?? [])];
  return aspectsOf(def).map((a) => ({
    id: a.id,
    views: a.view ? [a.view] : allowed,
    spoken: a.spoken,
  }));
}
