/**
 * How strongly each muscle group is drawn at each moment (MV-2, ADR-0031).
 *
 * This is a model, not a measurement: published numbers give one level per
 * exercise and muscle, and evidence for how it changes inside a rep is thin.
 * The model says: a muscle works most when the movement is deepest and while
 * the body is pushed back against gravity, and hardly at the rest position.
 * Its height is the measured level relative to the exercise's top level.
 */
import type { EngineEvent, EngineSnapshot } from '../engine';
import type { ExerciseDef } from '../exercise';
import type { JointRef } from '../joints';
import { SideSelector } from '../measures';
import type { Landmark } from '../pose';
import { PostureGate } from '../posture';
import type {
  EvidenceGrade,
  ExerciseMuscles,
  MuscleLevel,
  MuscleRole,
} from './evidence';

/** Progress below which a rep counts as "at rest" and above as "deep". */
const REST_PROGRESS = 0.15;
/** Share of the peak reached at the ROM target; the rest needs going past. */
const AT_TARGET = 0.95;
/** Progress beyond the target over which most of that rest is reached. */
const PAST_TARGET = 0.3;
/** Drive while yielding to gravity, relative to pushing against it. */
export const YIELD_FACTOR = 0.85;
/** The direction of movement is judged over this time, ms. */
const DIRECTION_MS = 150;
/** Change of progress in that time that counts as fully moving. */
const FULL_MOVE = 0.1;
/** Fastest change of the drive, per second (no flicker: MV-2d). */
export const MAX_SLEW_PER_S = 2.9;
/** A missing measurement is bridged this long, ms. */
const BRIDGE_MS = 250;
/** The rest value of an `ofRest` measure is its extreme over this time, ms. */
const REST_WINDOW_MS = 8000;
/** A hold that no longer looks like the position fades after this, ms. */
const HOLD_GRACE_MS = 250;
/**
 * Until the counter has seen a rep, nothing says that the movement is this
 * exercise: bending over to pick something up also bends the knees. The
 * muscles are drawn faintly until then.
 */
export const UNCONFIRMED_FACTOR = 0.4;
/** Longest frame gap the slew limit and the work sum trust, ms. */
const MAX_DT_MS = 200;

/** Display weight of an unmeasured muscle (grade C): not evidence. */
export const UNMEASURED_WEIGHT = { main: 2, support: 1 } as const;

export type MuscleWeight = {
  group: string;
  role: Exclude<MuscleRole, 'idle'>;
  grade: EvidenceGrade;
  /** Measured level, or null on grade C. */
  level: MuscleLevel | null;
  /** 0..4 on the scale of the levels: the level, or UNMEASURED_WEIGHT. */
  strength: number;
  /** strength / the exercise's highest strength, 0..1. */
  share: number;
};

/** The drawn muscles of an exercise with their relative weights. */
export function muscleWeights(ex: ExerciseMuscles): MuscleWeight[] {
  const drawn = ex.muscles.flatMap((m) =>
    m.role === 'idle'
      ? []
      : [
          {
            group: m.group,
            role: m.role,
            grade: m.grade,
            level: m.level ?? null,
            strength: m.level ?? UNMEASURED_WEIGHT[m.role],
          },
        ]
  );
  const top = Math.max(1, ...drawn.map((d) => d.strength));
  return drawn.map((d) => ({ ...d, share: d.strength / top }));
}

export type RomRange = {
  angle: string;
  start: number;
  target: number;
  /** Values are fractions of the value at rest (heights in the image). */
  ofRest?: boolean;
};

/**
 * The measures that tell how deep a rep is seen from `view`, best first:
 * the signals the counter counts with (so that a counted rep always lights
 * the muscles), then `rom`, or the limits of the two phases without one.
 */
export function progressRanges(
  def: ExerciseDef,
  view: 'front' | 'side' | null = null
): RomRange[] {
  if (def.mode !== 'rep') return [];
  const out: RomRange[] = [];
  const signals = def.counter?.signals ?? {};
  const lists = view && signals[view] ? [signals[view]] : [];
  for (const s of lists.flat()) {
    if (!s?.rom) continue;
    out.push({
      angle: s.measure,
      start: s.rom.start,
      target: s.rom.target,
      ...(s.scale === 'rest' ? { ofRest: true } : {}),
    });
  }
  if (def.rom) {
    const { angle, start, target } = def.rom;
    if (!out.some((r) => r.angle === angle)) out.push({ angle, start, target });
  } else {
    const [first, second] = def.repSequence;
    const cond = (id: string | undefined) =>
      def.phases.find((p) => p.id === id)?.when[0];
    const a = cond(first);
    const b = cond(second);
    const from = a?.min ?? a?.max;
    const to = b?.max ?? b?.min;
    // The limits are where the phases begin; the movement goes on past both.
    if (a && b && a.angle === b.angle && from !== undefined && to !== undefined)
      out.push({
        angle: a.angle,
        start: from + (from - to),
        target: to - (from - to),
      });
  }
  return out.filter((r) => r.start !== r.target);
}

/** 0 at the start of the range of motion, 1 at its target (may exceed 1). */
export function romProgress(range: RomRange, value: number): number {
  return (range.start - value) / (range.start - range.target);
}

export type MuscleMoment = {
  mode: 'rep' | 'hold';
  /** romProgress, for reps. */
  progress?: number;
  /** Moving towards the target (1), away from it (-1), or neither. */
  direction?: number;
  /** The movement towards the target goes with gravity (squat, push-up). */
  descends?: boolean;
  /** Hold exercises: the position is being held. */
  holding?: boolean;
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** The model: 0..1 for one moment of an exercise. Pure. */
export function muscleDrive(m: MuscleMoment): number {
  if (m.mode === 'hold') return m.holding ? 1 : 0;
  const p = m.progress ?? 0;
  const x = clamp01((p - REST_PROGRESS) / (1 - REST_PROGRESS));
  const depth =
    AT_TARGET * x * x * (3 - 2 * x) +
    (1 - AT_TARGET) * (1 - Math.exp(-Math.max(0, p - 1) / PAST_TARGET));
  // The yielding half: down in a squat, back down in a sit-up.
  const d = Math.max(-1, Math.min(1, m.direction ?? 0));
  const yielding = clamp01(m.descends ? d : -d);
  return depth * (1 - (1 - YIELD_FACTOR) * yielding);
}

/** One drawn value per muscle group, 0..1. */
export type MuscleValues = Record<string, number>;

/** What the tracker reads each frame, next to the engine's snapshot. */
export type MuscleFrame = {
  /** Events of this frame (only the REP_* ones are read). */
  events?: readonly EngineEvent[];
  /** Landmarks of this frame; null when nobody was seen. */
  landmarks?: readonly Landmark[] | null;
  /** Image width / height. */
  aspect?: number;
};

/**
 * Feeds engine snapshots, gives the drive and the value of every drawn
 * muscle, and sums the work of the set (MV-5). It only reads the engine:
 * counting never depends on it. Deterministic.
 */
export class MuscleTracker {
  readonly weights: MuscleWeight[];
  private readonly ranges: Record<'front' | 'side' | 'other', RomRange[]>;
  private readonly descends: boolean;
  private readonly secondPhase: string | undefined;
  private readonly gate: PostureGate;
  private readonly required: JointRef[];
  private readonly sides = new SideSelector('best');
  private lastT: number | null = null;
  private level = 0;
  private work = 0;
  private confirmed = false;
  private factor = UNCONFIRMED_FACTOR;
  private failSince: number | null = null;
  private current: number | null = null;
  private currentT = -Infinity;
  private recent: Array<{ t: number; p: number }> = [];
  private readonly rest = new Map<string, Array<{ t: number; v: number }>>();

  constructor(
    private readonly def: ExerciseDef,
    muscles: ExerciseMuscles
  ) {
    this.weights = muscleWeights(muscles);
    this.ranges = {
      front: progressRanges(def, 'front'),
      side: progressRanges(def, 'side'),
      other: progressRanges(def),
    };
    this.descends = def.repSequence[0] === 'up';
    this.secondPhase = def.repSequence[1];
    this.gate = new PostureGate(def.postureGate, def.mode === 'hold');
    this.required = (def.postureGate.required ?? [
      'shoulder',
      'hip',
    ]) as JointRef[];
  }

  /** Current drive, 0..1. */
  get drive(): number {
    return this.level;
  }

  /** Depth of the rep in the last frame, or null when it cannot be read. */
  get progress(): number | null {
    return this.current;
  }

  /** Current value of each drawn group: drive × share. */
  values(): MuscleValues {
    const out: MuscleValues = {};
    for (const w of this.weights) out[w.group] = this.level * w.share;
    return out;
  }

  /** Drive × time so far, seconds. */
  get workSec(): number {
    return this.work;
  }

  /** Depth from the first measure that can be read, or null. */
  private readProgress(snap: EngineSnapshot): number | null {
    const ranges = this.ranges[snap.view ?? 'other'];
    if (ranges.length === 0) return snap.phase === this.secondPhase ? 1 : 0;
    let found: number | null = null;
    for (const r of ranges) {
      let v = snap.angles[r.angle];
      if (v === undefined || !Number.isFinite(v)) continue;
      if (r.ofRest) {
        const seen = this.rest.get(r.angle) ?? [];
        this.rest.set(r.angle, seen);
        // Largest value of the window, oldest first (monotonic queue).
        while (seen.length && seen[seen.length - 1]!.v <= v) seen.pop();
        seen.push({ t: snap.t, v });
        while (snap.t - seen[0]!.t > REST_WINDOW_MS) seen.shift();
        const top = seen[0]!.v;
        if (!(top > 0)) continue;
        v /= top;
      }
      found ??= romProgress(r, v);
    }
    return found;
  }

  private wantHold(snap: EngineSnapshot, frame: MuscleFrame): number {
    if (!snap.hold.holding) return 0;
    // The engine keeps a hold through seconds of doubt, so that the clock
    // does not stop on a glitch. The colour follows the body sooner.
    const lm = frame.landmarks;
    const fits =
      lm === undefined ||
      (lm !== null &&
        this.gate.check(
          lm,
          this.sides.select(lm, this.required),
          frame.aspect ?? 1
        ));
    if (fits) this.failSince = null;
    else this.failSince ??= snap.t;
    const lost =
      this.failSince !== null && snap.t - this.failSince >= HOLD_GRACE_MS;
    return muscleDrive({ mode: 'hold', holding: !lost });
  }

  private wantRep(snap: EngineSnapshot, frame: MuscleFrame): number {
    for (const e of frame.events ?? []) {
      if (e.type === 'REP_PENDING') this.confirmed = true;
      if (e.type === 'REP_CANCELLED') this.confirmed = false;
    }
    const seen = frame.landmarks !== null;
    const p = seen ? this.readProgress(snap) : null;
    if (p !== null) {
      this.current = p;
      this.currentT = snap.t;
      this.recent.push({ t: snap.t, p });
    } else if (snap.t - this.currentT > BRIDGE_MS) {
      this.current = null;
      this.recent = [];
    }
    while (this.recent.length && snap.t - this.recent[0]!.t > DIRECTION_MS)
      this.recent.shift();
    if (
      this.current === null ||
      !snap.armed ||
      snap.pose !== 'ok' ||
      snap.posture !== 'ok' ||
      snap.viewMismatch !== null
    )
      return 0;
    const first = this.recent[0];
    const drive = muscleDrive({
      mode: 'rep',
      progress: this.current,
      direction: first ? (this.current - first.p) / FULL_MOVE : 0,
      descends: this.descends,
    });
    // Changed between reps only: a step inside one would move its peak.
    if (this.current < REST_PROGRESS)
      this.factor =
        this.confirmed || snap.reps.total > 0 ? 1 : UNCONFIRMED_FACTOR;
    return drive * this.factor;
  }

  /** One frame, after the engine has processed it. Returns the drive. */
  update(snap: EngineSnapshot, frame: MuscleFrame = {}): number {
    const want =
      this.def.mode === 'hold'
        ? this.wantHold(snap, frame)
        : this.wantRep(snap, frame);
    const dt =
      this.lastT === null
        ? 0
        : Math.min(MAX_DT_MS, Math.max(0, snap.t - this.lastT));
    this.lastT = snap.t;
    const max = (MAX_SLEW_PER_S * dt) / 1000;
    this.level += Math.max(-max, Math.min(max, want - this.level));
    this.work += (this.level * dt) / 1000;
    return this.level;
  }
}
