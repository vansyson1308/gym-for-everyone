/**
 * Workouts kept on the device (R21, ADR-0035). Pure logic over any
 * key-value store, so that the page, the app and the tests share it.
 *
 * Rules: numbers only (no frames, no joints, no body data); one key for each
 * workout, so that two tabs never write over each other's; a damaged or full
 * store never breaks a workout and never loses what is there, readable or
 * not; deleting removes every key this module ever wrote.
 */
import type { ExerciseDef } from '@gfe/core';
import {
  clampPlan,
  defaultPlan,
  didSomething,
  normalizePlan,
  type Effort,
  type WorkoutPlan,
  type WorkoutSummary,
} from './workout';
import {
  nextWorkout,
  reachedTarget,
  stepUp,
  type Advice,
  type DoneWorkout,
  type HoldRecord,
  type PastWorkout,
} from './advice';

/** Each workout has its own key: this, then its id. */
export const WORKOUT_PREFIX = 'gfe.workout.';
/**
 * R13: `[{ date, exercise, sets: [{ counted, goodForm }] }]`. Taken over
 * once; rows that cannot be read stay here.
 */
export const OLD_HISTORY_KEY = 'gfe.history.v1';
/** The person's choice to keep workouts on this device. */
export const KEEP_KEY = 'gfe.history.keep';
export const DRAFT_KEY = 'gfe.draft.v1';
export const MAX_WORKOUTS = 200;

/** The part of the browser's storage this module uses. */
export type KeyValueStore = {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type SavedSet = {
  counted: number;
  /** Reps seen well enough to comment on; null in records before R21. */
  assessed: number | null;
  /** Null when the camera did not judge (by hand, or an ungraded exercise). */
  goodForm: number | null;
  heldMs: number | null;
  /** A hold the camera judged (R23): what the next suggestion needs. */
  hold?: HoldRecord;
  /** Time the camera could not count or time, ms (R23). */
  blindMs?: number;
  /** …how long a rep took, ms, and how many it may have missed (R24). */
  repMs?: number;
  mayMiss?: number;
  /** Reps with a fault the app only measures on trial (R23). */
  unjudged?: number;
  effort: Effort | null;
  restMs: number | null;
};

export type SavedWorkout = {
  /** Start time and exercise: the same workout is never saved twice. */
  id: string;
  date: string;
  exercise: string;
  /** `manual`: typed in. `camera`: counted by the app. */
  source: 'camera' | 'manual';
  end: WorkoutSummary['end'];
  plan: WorkoutPlan | null;
  sets: SavedSet[];
  /**
   * Counts the workouts this device knew of when it began: which came later,
   * also where a clock was wrong. Absent in records before R21.
   */
  order?: number;
  /**
   * When the person said that something hurt: that can be long after the
   * workout began, with another one done in between (in another tab).
   */
  hurtAt?: string;
};

const VERSION = 2;

export type LoadResult = {
  workouts: SavedWorkout[];
  /** Some of what is stored cannot be read. It stays where it is. */
  damaged: boolean;
  /** Nothing can be read now: not the same as nothing kept. */
  unavailable: boolean;
};
export type SaveResult = 'saved' | 'full' | 'unavailable';

export function workoutId(startedAt: number, exercise: string): string {
  return `${new Date(startedAt).toISOString()}#${exercise}`;
}
/** When the workout with this id began; NaN when the id does not say. */
const startOf = (id: string) => Date.parse(id.split('#')[0]!);

const holdOf = ({ seen, faultMs, danger, outMs }: HoldRecord): HoldRecord => ({
  seen,
  faultMs,
  danger,
  outMs,
});

export function toSaved(
  id: string,
  date: string,
  exercise: string,
  plan: WorkoutPlan,
  s: WorkoutSummary
): SavedWorkout {
  const judged = s.graded && s.source === 'camera';
  return {
    id,
    date,
    exercise,
    source: s.source,
    end: s.end,
    plan,
    sets: s.sets.map((x) => ({
      counted: x.counted,
      assessed: x.source === 'camera' ? x.assessed : null,
      goodForm: judged ? x.goodForm : null,
      heldMs: x.heldMs,
      ...(x.hold && (judged || s.source === 'manual')
        ? { hold: holdOf(x.hold) }
        : {}),
      ...(x.blindMs > 0 ? { blindMs: x.blindMs } : {}),
      ...(x.blindMs > 0 && x.repMs ? { repMs: x.repMs } : {}),
      ...(x.mayMiss ? { mayMiss: x.mayMiss } : {}),
      ...(x.unjudged > 0 ? { unjudged: x.unjudged } : {}),
      effort: x.effort,
      restMs: x.restMs,
    })),
  };
}

const isNum = (x: unknown): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x >= 0;
const numOrNull = (x: unknown) => (isNum(x) ? x : null);
const EFFORT_SET = new Set(['easy', 'ok', 'hard', 'unsure']);
const END_SET = new Set(['done', 'early', 'discomfort']);

/** Absent in records before R23; one that makes no sense is left out. */
function readHold(x: unknown): Pick<SavedSet, 'hold'> {
  if (typeof x !== 'object' || x === null) return {};
  const { seen, faultMs, danger, outMs } = x as Record<string, unknown>;
  return isNum(faultMs) && typeof danger === 'boolean'
    ? {
        hold: {
          seen: numOrNull(seen),
          faultMs,
          danger,
          outMs: isNum(outMs) ? outMs : 0,
        },
      }
    : {};
}

/** Left out of a record when there is none. */
const readCount = <K extends 'blindMs' | 'repMs' | 'mayMiss' | 'unjudged'>(
  k: K,
  x: unknown
) => (isNum(x) && x > 0 ? { [k]: x } : {}) as Partial<Record<K, number>>;

function readSet(x: unknown): SavedSet | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  if (!isNum(o.counted)) return null;
  return {
    counted: o.counted,
    assessed: numOrNull(o.assessed),
    goodForm: numOrNull(o.goodForm),
    heldMs: numOrNull(o.heldMs),
    ...readHold(o.hold),
    ...readCount('blindMs', o.blindMs),
    ...readCount('repMs', o.repMs),
    ...readCount('mayMiss', o.mayMiss),
    ...readCount('unjudged', o.unjudged),
    effort: EFFORT_SET.has(o.effort as string) ? (o.effort as Effort) : null,
    restMs: numOrNull(o.restMs),
  };
}

function readPlan(x: unknown): WorkoutPlan | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  if (!isNum(o.sets) || !isNum(o.restSec)) return null;
  return {
    sets: o.sets,
    restSec: o.restSec,
    reps: numOrNull(o.reps),
    holdSec: numOrNull(o.holdSec),
  };
}

/** One record of either version, or null when it makes no sense. */
export function readWorkout(x: unknown): SavedWorkout | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  if (typeof o.exercise !== 'string' || typeof o.date !== 'string') return null;
  const start = Date.parse(o.date);
  if (Number.isNaN(start) || !Array.isArray(o.sets)) return null;
  // Records before R21 have neither field. A value this version does not
  // know is not guessed: "ended well" might be the wrong guess.
  const end = o.end ?? 'done';
  const source = o.source ?? 'camera';
  if (!END_SET.has(end as string)) return null;
  if (source !== 'camera' && source !== 'manual') return null;
  const sets = o.sets.map(readSet);
  if (sets.some((s) => s === null)) return null;
  return {
    id: typeof o.id === 'string' ? o.id : workoutId(start, o.exercise),
    date: o.date,
    exercise: o.exercise,
    source,
    end: end as SavedWorkout['end'],
    plan: readPlan(o.plan),
    sets: sets as SavedSet[],
    ...(isNum(o.order) ? { order: o.order } : {}),
    ...(typeof o.hurtAt === 'string' && !Number.isNaN(Date.parse(o.hurtAt))
      ? { hurtAt: o.hurtAt }
      : {}),
  };
}

const at = (w: SavedWorkout) => Date.parse(w.date);
/** Above 0: `a` came after `b`. */
export const later = (a: SavedWorkout, b: SavedWorkout) =>
  (a.order ?? 0) - (b.order ?? 0) || at(a) - at(b);

/** Newest first, one record per id: the copy that tells most of it. */
export function tidy(list: readonly SavedWorkout[]): SavedWorkout[] {
  const by = new Map<string, SavedWorkout>();
  for (const w of list) {
    const there = by.get(w.id);
    if (!there || isFurther(w, there)) by.set(w.id, w);
  }
  return [...by.values()].sort((a, b) => later(b, a));
}

const total = (w: SavedWorkout, of: (s: SavedSet) => number | null) =>
  w.sets.reduce((a, s) => a + (of(s) ?? 0), 0);
/** What was done: sets, repetitions, time held. */
const work = (w: SavedWorkout) => [
  w.sets.length,
  total(w, (s) => s.counted),
  total(w, (s) => s.heldMs),
];
/** Whether more was done in `a` than in `b`, an earlier copy of it. */
export function didMore(a: SavedWorkout, b: SavedWorkout): boolean {
  const y = work(b);
  return work(a).some((n, i) => n > y[i]!);
}

/**
 * How far a record is: whether something hurt (never taken back by a copy
 * that does not know of it), its sets, whether it ended, the answers given,
 * what was done in the sets.
 */
const progress = (w: SavedWorkout) => [
  w.end === 'discomfort' ? 1 : 0,
  w.sets.length,
  w.end === 'early' ? 0 : 1,
  w.sets.filter((x) => x.effort !== null).length,
  ...work(w),
];
/** Two copies of one workout: whether `a` tells more of it than `b`. */
export function isFurther(a: SavedWorkout, b: SavedWorkout): boolean {
  const [x, y] = [progress(a), progress(b)];
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i]! > y[i]!;
}

/** Something was done, or something hurt: worth a line in the history. */
export const worthKeeping = (w: SavedWorkout): boolean =>
  w.end === 'discomfort' || w.sets.some(didSomething);

const whyNot = (e: unknown): 'full' | 'unavailable' =>
  /quota/i.test((e as { name?: string } | null)?.name ?? '')
    ? 'full'
    : 'unavailable';

const workoutKey = (id: string) => WORKOUT_PREFIX + id;

function parse(raw: string | null): unknown {
  try {
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** The R13 list, row by row; `null` when there is none. */
function oldRows(s: KeyValueStore): unknown[] | null {
  const raw = s.getItem(OLD_HISTORY_KEY);
  if (raw === null) return null;
  const x = parse(raw);
  return Array.isArray(x) ? x : [raw];
}

/** Written and deleted at once, to see whether there is room. */
const PROBE_KEY = 'gfe.probe';

export class HistoryStore {
  constructor(private readonly store: () => KeyValueStore | null) {}

  /** Storage can be missing or throw (private window, blocked cookies). */
  private use<T>(f: (s: KeyValueStore) => T, otherwise: T): T {
    try {
      const s = this.store();
      return s ? f(s) : otherwise;
    } catch {
      return otherwise;
    }
  }

  /** Every stored workout: its id, its text, and what can be read of it. */
  private all(s: KeyValueStore) {
    return Array.from({ length: s.length }, (_, i) => s.key(i))
      .filter((k): k is string => k !== null && k.startsWith(WORKOUT_PREFIX))
      .map((k) => {
        const id = k.slice(WORKOUT_PREFIX.length);
        const raw = s.getItem(k);
        const w = readWorkout(parse(raw));
        return { id, raw, w: w && { ...w, id } };
      });
  }

  private text = (w: SavedWorkout) =>
    JSON.stringify({ version: VERSION, ...w });
  private put(s: KeyValueStore, w: SavedWorkout): void {
    s.setItem(workoutKey(w.id), this.text(w));
  }
  private putOld(s: KeyValueStore, rows: unknown[]): void {
    if (rows.length === 0) s.removeItem(OLD_HISTORY_KEY);
    else s.setItem(OLD_HISTORY_KEY, JSON.stringify(rows));
  }

  /** Gives each readable row of the R13 list its own key; else it waits. */
  private takeOver(s: KeyValueStore): SavedWorkout[] {
    const rows = oldRows(s);
    const list = (rows ?? [])
      .map(readWorkout)
      .filter((w): w is SavedWorkout => w !== null);
    if (!rows || list.length === 0) return list;
    try {
      const fresh = list.filter((w) => s.getItem(workoutKey(w.id)) === null);
      // All of them or none: copies next to the list would use up the room
      // that the next workout needs.
      try {
        s.setItem(
          PROBE_KEY,
          fresh.map((w) => workoutKey(w.id) + this.text(w)).join('')
        );
      } finally {
        s.removeItem(PROBE_KEY);
      }
      for (const w of fresh) this.put(s, w);
      this.putOld(
        s,
        rows.filter((x) => readWorkout(x) === null)
      );
    } catch {
      // No room to move it now: it is read from where it is.
    }
    return list;
  }

  load(): LoadResult {
    return this.use<LoadResult>(
      (s) => {
        const old = this.takeOver(s);
        const all = this.all(s);
        const own = all.flatMap((x) => (x.w ? [x.w] : []));
        return {
          workouts: tidy([...own, ...old]),
          damaged:
            own.length < all.length ||
            (oldRows(s) ?? []).some((x) => readWorkout(x) === null),
          unavailable: false,
        };
      },
      { workouts: [], damaged: false, unavailable: true }
    );
  }

  /** Whether a workout has its record; null when nobody can tell now. */
  has(id: string): boolean | null {
    return this.use<boolean | null>(
      (s) => s.getItem(workoutKey(id)) !== null,
      null
    );
  }

  /**
   * Saves a workout, or replaces its record: never with an older copy of it
   * (a tab opened twice, a workout cut off and found again).
   */
  save(w: SavedWorkout): SaveResult {
    try {
      const s = this.store();
      if (!s) return 'unavailable';
      const there = readWorkout(parse(s.getItem(workoutKey(w.id))));
      if (there && isFurther(there, w)) return 'saved';
      this.put(s, w);
    } catch (e) {
      return whyNot(e);
    }
    this.trim(w.id);
    return 'saved';
  }

  /** The oldest go when there are too many; never the one just saved. */
  private trim(saved: string): void {
    this.use((s) => {
      const own = this.all(s).flatMap((x) => (x.w ? [x.w] : []));
      for (const w of tidy(own).slice(MAX_WORKOUTS))
        if (w.id !== saved) s.removeItem(workoutKey(w.id));
    }, undefined);
  }

  /** Deletes one workout; true when it is gone. */
  remove(id: string): boolean {
    return this.use((s) => {
      s.removeItem(workoutKey(id));
      const rows = oldRows(s) ?? [];
      const left = rows.filter((x) => readWorkout(x)?.id !== id);
      if (left.length < rows.length) this.putOld(s, left);
      return s.getItem(workoutKey(id)) === null;
    }, false);
  }

  /**
   * Every key this module ever wrote. The choice to keep goes first: by that
   * another tab tells this from one workout deleted, at any moment of it.
   */
  clear(): boolean {
    return this.use((s) => {
      const keys = () => [
        ...[KEEP_KEY, OLD_HISTORY_KEY].filter((k) => s.getItem(k) !== null),
        ...this.all(s).map((x) => workoutKey(x.id)),
      ];
      for (const k of keys()) s.removeItem(k);
      return keys().length === 0;
    }, false);
  }

  /** Everything stored, as it is, for the person's own copy. */
  export(): string {
    const { workouts } = this.load();
    const { rows, unread } = this.use(
      (s) => {
        const all = this.all(s);
        return {
          rows: new Map(all.map((x) => [x.id, parse(x.raw)])),
          unread: [
            ...all.filter((x) => !x.w).map((x) => x.raw),
            ...(oldRows(s) ?? []).filter((x) => readWorkout(x) === null),
          ],
        };
      },
      { rows: new Map<string, unknown>(), unread: [] }
    );
    return JSON.stringify(
      {
        app: 'gym-for-everyone',
        version: VERSION,
        workouts: workouts.map((w) => rows.get(w.id) ?? w),
        ...(unread.length > 0 ? { damaged: unread } : {}),
      },
      null,
      2
    );
  }

  /** Whether a choice is written down; null when nobody can tell now. */
  chose(): boolean | null {
    return this.use<boolean | null>((s) => s.getItem(KEEP_KEY) !== null, null);
  }

  /** null: never asked. */
  get keep(): boolean | null {
    const v = this.use((s) => s.getItem(KEEP_KEY), null);
    return v === null ? null : v === 'yes';
  }

  set keep(on: boolean) {
    this.choose(on);
  }

  /** Writes the choice down; `saved` only when it is really there. */
  choose(on: boolean): SaveResult {
    try {
      const s = this.store();
      if (!s) return 'unavailable';
      try {
        s.setItem(KEEP_KEY, on ? 'yes' : 'no');
      } catch (e) {
        // No room for "no" is no reason to go on keeping workouts.
        if (!on) s.removeItem(KEEP_KEY);
        throw e;
      }
      return this.keep === on ? 'saved' : 'unavailable';
    } catch (e) {
      return whyNot(e);
    }
  }
}

/** Earlier workouts of an exercise, newest first, for the advice. */
export function pastOf(
  workouts: readonly SavedWorkout[],
  exercise: string,
  exceptId: string
): PastWorkout[] {
  return workouts
    .filter((w) => w.exercise === exercise && w.id !== exceptId && w.plan)
    .map((w) => {
      const plan = clampPlan(w.plan!);
      return {
        plan,
        end: w.end,
        reached: reachedTarget(plan, w),
        efforts: w.sets.map((s) => s.effort),
      };
    });
}

const DAY_MS = 24 * 3600 * 1000;
/** After this long away the app suggests the same again, never more. */
export const LONG_AGO_MS = 14 * DAY_MS;

const toldAt = (w: SavedWorkout) =>
  Math.max(at(w), Date.parse(w.hurtAt ?? w.date));
const toCome = (t: number, now: number) => t > now + DAY_MS;

/**
 * Whether `a` surely began after the pain in `b` was reported: by the count,
 * and by the clock as well (two tabs count apart). A time still to come is a
 * clock that was wrong. For the pain, the count alone has to do then; for
 * `a`, it proves nothing. Nor is pain reported before its workout begins.
 */
function surelyAfter(a: SavedWorkout, b: SavedWorkout, now: number): boolean {
  const told = toldAt(b);
  return (
    later(a, b) > 0 &&
    !toCome(at(a), now) &&
    (at(a) > told || toCome(told, now))
  );
}

/** Every set of its plan, each with its full target: "xong một buổi". */
const wholeDone = (w: SavedWorkout): boolean =>
  w.plan !== null && reachedTarget(clampPlan(w.plan), w);

/** At least a whole workout of the exercise's own start (R24). */
const startDone = (
  def: ExerciseDef,
  w: Parameters<typeof reachedTarget>[1]
): boolean => reachedTarget(defaultPlan(def), w);

/** Workouts of this exercise since that pain that `is` holds for. */
const since = (
  workouts: readonly SavedWorkout[],
  pain: SavedWorkout,
  def: ExerciseDef,
  now: number,
  is: (w: SavedWorkout) => boolean
): number =>
  workouts.filter(
    (w) => w.exercise === def.id && is(w) && surelyAfter(w, pain, now)
  ).length;

/**
 * How many workouts of the exercise's own start answer that pain: one; two
 * when the clock was changed since, and only the count can say what came
 * after what (R24).
 */
const askedFor = (pain: SavedWorkout, now: number): number =>
  toCome(toldAt(pain), now) ? 2 : 1;

/**
 * Something hurt, in any exercise, and this one has not been done since as
 * its own start asks: a workout stopped early proves nothing, nor does one
 * repetition and "Xong hiệp" (R23), nor a plan of three repetitions (R24).
 */
const standingPain = (
  workouts: readonly SavedWorkout[],
  def: ExerciseDef,
  now: number
): SavedWorkout | undefined =>
  workouts.find(
    (w) =>
      w.end === 'discomfort' &&
      since(workouts, w, def, now, (d) => startDone(def, d)) < askedFor(w, now)
  );
export const painStands = (
  workouts: readonly SavedWorkout[],
  def: ExerciseDef,
  now: number
): boolean => standingPain(workouts, def, now) !== undefined;

/** One step from below towards `start`: repetitions first, then a set. */
function towards(start: WorkoutPlan, p: WorkoutPlan): WorkoutPlan {
  const up = noMoreThan(stepUp(p) ?? p, start);
  const next = { ...up, sets: p.sets, restSec: p.restSec };
  return equalPlans(next, p) && p.sets < start.sets
    ? { ...p, sets: p.sets + 1 }
    : next;
}

/**
 * What pain leaves of a suggestion: a plan above the exercise's own start
 * goes back to it, and nothing is added, or (R24) after a smaller workout
 * that was `well` no more than the way back to that start.
 */
function cautious(
  def: ExerciseDef,
  plan: WorkoutPlan,
  a: Advice,
  well: boolean
): Advice {
  if (!a.plan) return a;
  const own = defaultPlan(def);
  const asked = a.kind === 'more' ? plan : a.plan;
  const start = noMoreThan(asked, own);
  if (!equalPlans(start, asked))
    return { kind: 'less', plan: start, reasons: ['painRestart'] };
  if (a.kind !== 'more') return a;
  const next = well ? towards(own, plan) : plan;
  return equalPlans(next, plan)
    ? { kind: 'same', plan, reasons: ['painBefore'] }
    : { ...a, plan: next };
}

/**
 * The suggestion right after a workout. Nothing is added on the first one
 * of an exercise that was done to the end after something hurt; one stopped
 * early before that starts again lower.
 */
export function adviceAfter(
  plan: WorkoutPlan,
  s: DoneWorkout,
  others: readonly SavedWorkout[],
  def: ExerciseDef,
  id: string,
  now: number
): Advice {
  const rest = others.filter((w) => w.id !== id);
  const a = nextWorkout(plan, s, pastOf(rest, def.id, id));
  const pain = standingPain(rest, def, now);
  if (!pain) return a;
  // Told while this one was going on (in another tab): it proves nothing.
  const told = toldAt(pain);
  const before = startOf(id) <= told && !toCome(told, now);
  if (before || !reachedTarget(plan, s)) return cautious(def, plan, a, false);
  const starts = since(rest, pain, def, now, (w) => startDone(def, w));
  const over = startDone(def, s) && starts + 1 >= askedFor(pain, now);
  if (!over)
    return cautious(def, plan, a, since(rest, pain, def, now, wholeDone) > 0);
  return a.kind === 'more'
    ? { kind: 'same', plan, reasons: ['painBefore'] }
    : a;
}

/**
 * The suggestion for the next workout of an exercise, from what is kept on
 * the device (newest first); null without a workout to go by.
 */
export function suggestionFor(
  workouts: readonly SavedWorkout[],
  def: ExerciseDef,
  now: number
): { from: SavedWorkout; advice: Advice } | null {
  const exercise = def.id;
  const own = workouts.filter((w) => w.exercise === exercise && w.plan);
  const pain = standingPain(workouts, def, now);
  // It hurt in this very one, and nothing was surely done after that.
  const last = own[0];
  const from =
    last && pain && own.includes(pain) && !surelyAfter(last, pain, now)
      ? pain
      : last;
  if (!from) return null;
  const plan = clampPlan(from.plan!);
  const sum = (f: (x: SavedSet) => number) =>
    from.sets.reduce((a, x) => a + f(x), 0);
  let advice = adviceAfter(
    plan,
    {
      end: from.end,
      source: from.source,
      graded: from.sets.some((x) => x.goodForm !== null),
      counted: sum((x) => x.counted),
      assessed: sum((x) => x.assessed ?? x.counted),
      goodForm: sum((x) => x.goodForm ?? x.assessed ?? x.counted),
      sets: from.sets,
    },
    workouts.slice(workouts.indexOf(from) + 1),
    def,
    from.id,
    now
  );
  // It hurt since, in any exercise. (In this very one: no target at all.)
  if (pain)
    advice = cautious(
      def,
      plan,
      advice,
      since(workouts, pain, def, now, wholeDone) > 0
    );
  // Nor is anything added after a long time away.
  if (advice.kind === 'more' && now - Date.parse(from.date) > LONG_AGO_MS)
    return { from, advice: { kind: 'same', plan, reasons: ['longAgo'] } };
  return { from, advice };
}

const equalPlans = (a: WorkoutPlan, b: WorkoutPlan) =>
  a.sets === b.sets &&
  a.reps === b.reps &&
  a.holdSec === b.holdSec &&
  a.restSec === b.restSec;

/** `p` where it asks for less than `own`, else `own`; the longer rest. */
function noMoreThan(p: WorkoutPlan, own: WorkoutPlan): WorkoutPlan {
  const least = (a: number | null, b: number | null) =>
    a === null || b === null ? null : Math.min(a, b);
  return {
    sets: Math.min(p.sets, own.sets),
    reps: least(p.reps, own.reps),
    holdSec: least(p.holdSec, own.holdSec),
    restSec: Math.max(p.restSec, own.restSec),
  };
}

/**
 * `plan`, or less of it: after something hurt, in any exercise, never more
 * than the exercise's own start until it was done to the end once.
 */
export function afterPain(
  def: ExerciseDef,
  plan: WorkoutPlan,
  workouts: readonly SavedWorkout[],
  now: number
): WorkoutPlan {
  return painStands(workouts, def, now)
    ? noMoreThan(plan, defaultPlan(def))
    : plan;
}

/** The plan a new workout starts from: the last one done, else the own. */
export function startPlanFor(
  def: ExerciseDef,
  workouts: readonly SavedWorkout[],
  now: number
): WorkoutPlan {
  const from = suggestionFor(workouts, def, now)?.from;
  const last = from ? normalizePlan(def, from.plan!) : defaultPlan(def);
  return afterPain(def, last, workouts, now);
}

/** A workout one tab knows of, besides the history. */
export type TabWorkout = {
  w: SavedWorkout;
  /** Not decided on: offered on the choose screen. Else only remembered. */
  waits: boolean;
  /**
   * The history holds an earlier copy: that workout deleted there, it goes
   * here too.
   */
  older: boolean;
  /** The highest `order` in the history when this one got its own (R23). */
  base?: number;
  /**
   * It was in the history for a while, so every tab may know of it: its pain
   * is told to one that asks (R24).
   */
  shared?: boolean;
};

/**
 * Workouts cut off before the person said whether to keep them: a call, a
 * reload or the next workout must not lose one silently. And those that hurt,
 * kept or not. `store` is session storage: nothing outlives the tab unasked,
 * and no other tab writes there. But "Back" can bring a page back as it was
 * left, from before what a later page of this tab wrote (R23): so what is
 * there is looked at each time.
 */
export class TabStore {
  private list: TabWorkout[] = [];
  /** What was there when `list` was read or written. */
  private raw: string | null = null;
  constructor(private readonly store: () => KeyValueStore | null) {}

  /** Newest first; the same array as long as nothing changed. */
  read(): readonly TabWorkout[] {
    const raw = this.there();
    if (raw !== this.raw) {
      this.raw = raw;
      this.list = this.stored(raw);
    }
    return this.list;
  }

  /** Storage that cannot be read right now is as it was. */
  private there(): string | null {
    try {
      return this.store()?.getItem(DRAFT_KEY) ?? null;
    } catch {
      return this.raw;
    }
  }

  private stored(raw: string | null): TabWorkout[] {
    try {
      const x = parse(raw);
      if (!Array.isArray(x)) return [];
      return x.flatMap((row) => {
        const w = readWorkout(row?.w);
        // Nothing done is nothing to decide on, unless it hurt.
        return w && worthKeeping(w)
          ? [
              {
                w,
                waits: row.waits !== false,
                older: row.older === true,
                ...(isNum(row.base) ? { base: row.base } : {}),
                ...(row.shared === true ? { shared: true } : {}),
              },
            ]
          : [];
      });
    } catch {
      return [];
    }
  }

  private write(list: TabWorkout[]): boolean {
    this.list = list;
    try {
      const s = this.store();
      if (!s) return false;
      if (list.length === 0) s.removeItem(DRAFT_KEY);
      else s.setItem(DRAFT_KEY, JSON.stringify(list));
      return true;
    } catch {
      return false;
    } finally {
      this.raw = this.there();
    }
  }

  /**
   * Adds a workout, or replaces the one with the same id. False when it
   * would not survive a reload: this page still knows it.
   */
  put(e: TabWorkout): boolean {
    const others = this.read().filter((x) => x.w.id !== e.w.id);
    return this.write([e, ...others].sort((a, b) => later(b.w, a.w)));
  }
  drop(id: string): void {
    this.write(this.read().filter((x) => x.w.id !== id));
  }
}
