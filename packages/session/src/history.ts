/**
 * Workouts kept on the device (R21, ADR-0035). Pure logic over any
 * key-value store, so that the page, the app and the tests share it.
 *
 * Rules: numbers only (no frames, no joints, no body data); nothing is
 * written unless the person asked to keep it; a damaged or full store never
 * breaks a workout and never loses what is there, readable or not; a file
 * from a newer version of the app is read, never rewritten; deleting removes
 * every key this module ever wrote.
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
  type Advice,
  type DoneWorkout,
  type PastWorkout,
} from './advice';

export const HISTORY_KEY = 'gfe.history.v2';
/** R13: `[{ date, exercise, sets: [{ counted, goodForm }] }]`. */
export const OLD_HISTORY_KEY = 'gfe.history.v1';
/** What could not be read, kept aside until the person deletes it. */
export const DAMAGED_KEY = 'gfe.history.damaged';
/** The person's choice to keep workouts on this device. */
export const KEEP_KEY = 'gfe.history.keep';
export const DRAFT_KEY = 'gfe.draft.v1';
export const MAX_WORKOUTS = 200;

/** The part of the browser's storage this module uses. */
export type KeyValueStore = {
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
};

const VERSION = 2;
type HistoryFile = { version: typeof VERSION; workouts: unknown[] };

export type LoadResult = {
  workouts: SavedWorkout[];
  /** Records that could not be read were put aside (DAMAGED_KEY). */
  damaged: boolean;
  /** Written by a newer version of the app: read only. */
  newer: boolean;
};
export type SaveResult =
  | 'saved'
  | 'updated'
  | 'full'
  | 'unavailable'
  | 'newer'
  /** The person does not (or no longer) keep workouts on this device. */
  | 'off';

export function workoutId(startedAt: number, exercise: string): string {
  return `${new Date(startedAt).toISOString()}#${exercise}`;
}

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

function readSet(x: unknown): SavedSet | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  if (!isNum(o.counted)) return null;
  return {
    counted: o.counted,
    assessed: numOrNull(o.assessed),
    goodForm: numOrNull(o.goodForm),
    heldMs: numOrNull(o.heldMs),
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
  const at = Date.parse(o.date);
  if (Number.isNaN(at) || !Array.isArray(o.sets)) return null;
  // Records before R21 have neither field. A value this version does not
  // know is not guessed: "ended well" might be the wrong guess.
  const end = o.end ?? 'done';
  const source = o.source ?? 'camera';
  if (!END_SET.has(end as string)) return null;
  if (source !== 'camera' && source !== 'manual') return null;
  const sets = o.sets.map(readSet);
  if (sets.some((s) => s === null)) return null;
  return {
    id: typeof o.id === 'string' ? o.id : workoutId(at, o.exercise),
    date: o.date,
    exercise: o.exercise,
    source,
    end: end as SavedWorkout['end'],
    plan: readPlan(o.plan),
    sets: sets as SavedSet[],
  };
}

/** Parts set aside by earlier loads. */
function damagedParts(raw: string | null): unknown[] {
  if (raw === null) return [];
  try {
    const x: unknown = JSON.parse(raw);
    return Array.isArray(x) ? x : [raw];
  } catch {
    return [raw];
  }
}

/** Newest first, one record per id. */
export function tidy(list: readonly SavedWorkout[]): SavedWorkout[] {
  const by = new Map<string, SavedWorkout>();
  for (const w of list) if (!by.has(w.id)) by.set(w.id, w);
  return [...by.values()]
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, MAX_WORKOUTS);
}

/** Something was done, or something hurt: worth a line in the history. */
export const worthKeeping = (w: SavedWorkout): boolean =>
  w.end === 'discomfort' || w.sets.some(didSomething);

const whyNot = (e: unknown): 'full' | 'unavailable' =>
  /quota/i.test((e as { name?: string } | null)?.name ?? '')
    ? 'full'
    : 'unavailable';

type Parsed = {
  list: SavedWorkout[];
  /** Rows that make no sense to this version. */
  rows: unknown[];
  /** The whole text cannot be read. */
  broken: boolean;
  newer: boolean;
};
type Opened = LoadResult & {
  /** Unreadable rows there was no room to set aside: written back as is. */
  rows: unknown[];
  /** Unreadable as a whole and not set aside: nothing may replace it. */
  blocked: boolean;
};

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

  private parse(raw: string | null): Parsed {
    const out: Parsed = { list: [], rows: [], broken: false, newer: false };
    if (raw === null) return out;
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      return { ...out, broken: true };
    }
    const file = data as Partial<HistoryFile> | null;
    out.newer = !Array.isArray(data) && Number(file?.version) > VERSION;
    const rows = Array.isArray(data) ? data : file?.workouts;
    if (!Array.isArray(rows)) return { ...out, broken: true };
    for (const x of rows) {
      const w = readWorkout(x);
      if (w) out.list.push(w);
      else out.rows.push(x);
    }
    return out;
  }

  /**
   * Reads what is there. The old format is taken over once; anything that
   * cannot be read is set aside, never silently dropped. While there is no
   * room to set it aside it stays where it is (`rows`, `blocked`).
   */
  private open(s: KeyValueStore): Opened {
    const raw = s.getItem(HISTORY_KEY);
    const oldRaw = s.getItem(OLD_HISTORY_KEY);
    const now = this.parse(raw);
    const old = this.parse(oldRaw);
    const workouts = tidy([...now.list, ...old.list]);
    const aside = s.getItem(DAMAGED_KEY);
    const out: Opened = {
      workouts,
      damaged: aside !== null,
      newer: now.newer,
      rows: [],
      blocked: false,
    };
    if (now.newer) return out;
    const lost = [
      ...now.rows,
      ...(now.broken ? [raw] : []),
      ...old.rows,
      ...(old.broken ? [oldRaw] : []),
    ];
    if (lost.length === 0 && oldRaw === null) return out;
    if (lost.length > 0) {
      out.damaged = true;
      try {
        const parts = new Map(
          [...damagedParts(aside), ...lost].map((x) => [JSON.stringify(x), x])
        );
        s.setItem(DAMAGED_KEY, JSON.stringify([...parts.values()]));
      } catch {
        out.rows = now.rows;
        out.blocked = now.broken;
        return out;
      }
    }
    try {
      this.write(s, workouts);
      s.removeItem(OLD_HISTORY_KEY);
    } catch {
      // No room to tidy up now: the old data stays where it is.
    }
    return out;
  }

  load(): LoadResult {
    return this.use<LoadResult>(
      (s) => {
        const { workouts, damaged, newer } = this.open(s);
        return { workouts, damaged, newer };
      },
      { workouts: [], damaged: false, newer: false }
    );
  }

  private write(
    s: KeyValueStore,
    workouts: SavedWorkout[],
    rows: unknown[] = []
  ): void {
    const file: HistoryFile = {
      version: VERSION,
      workouts: [...workouts, ...rows],
    };
    s.setItem(HISTORY_KEY, JSON.stringify(file));
  }

  /** Saves a workout, or replaces the record with the same id. */
  save(w: SavedWorkout): SaveResult {
    try {
      const s = this.store();
      if (!s) return 'unavailable';
      const now = this.open(s);
      if (now.newer) return 'newer';
      // The only copy of something unreadable is never written over.
      if (now.blocked) return 'full';
      const had = now.workouts.some((x) => x.id === w.id);
      this.write(s, tidy([w, ...now.workouts]), now.rows);
      return had ? 'updated' : 'saved';
    } catch (e) {
      return whyNot(e);
    }
  }

  remove(id: string): void {
    this.use((s) => {
      const now = this.open(s);
      if (now.newer || now.blocked) return;
      const left = now.workouts.filter((w) => w.id !== id);
      if (left.length < now.workouts.length) this.write(s, left, now.rows);
    }, undefined);
  }

  /** Every key this module ever wrote, the choice to keep included. */
  clear(): boolean {
    return this.use((s) => {
      const keys = [
        HISTORY_KEY,
        OLD_HISTORY_KEY,
        DAMAGED_KEY,
        KEEP_KEY,
        DRAFT_KEY,
      ];
      for (const k of keys) s.removeItem(k);
      return keys.every((k) => s.getItem(k) === null);
    }, false);
  }

  /** Everything stored, for the person's own copy (damaged parts too). */
  export(): string {
    const { workouts, newer } = this.load();
    const damaged = this.use((s) => s.getItem(DAMAGED_KEY), null);
    const raw = newer ? this.use((s) => s.getItem(HISTORY_KEY), null) : null;
    return JSON.stringify(
      {
        app: 'gym-for-everyone',
        version: VERSION,
        workouts,
        ...(damaged ? { damaged } : {}),
        ...(raw ? { newer: raw } : {}),
      },
      null,
      2
    );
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

/**
 * Something hurt, in any exercise, and this one has not been done to the end
 * since: a workout stopped early proves nothing. `workouts`: newest first.
 */
function painStands(
  workouts: readonly SavedWorkout[],
  exercise: string
): boolean {
  const pain = workouts.findIndex((w) => w.end === 'discomfort');
  return (
    pain >= 0 &&
    !workouts
      .slice(0, pain)
      .some((w) => w.exercise === exercise && w.end === 'done')
  );
}

/**
 * The suggestion right after a workout. Nothing is added on the first one
 * of an exercise that was done to the end after something hurt.
 */
export function adviceAfter(
  plan: WorkoutPlan,
  s: DoneWorkout,
  others: readonly SavedWorkout[],
  exercise: string,
  id: string
): Advice {
  const rest = others.filter((w) => w.id !== id);
  const a = nextWorkout(plan, s, pastOf(rest, exercise, id));
  return a.kind === 'more' && painStands(rest, exercise)
    ? { kind: 'same', plan, reasons: ['painBefore'] }
    : a;
}

const DAY_MS = 24 * 3600 * 1000;
/** After this long away the app suggests the same again, never more. */
export const LONG_AGO_MS = 14 * DAY_MS;

/**
 * A date still to come is a clock that was wrong: it would hide every
 * workout after it, a painful one included.
 */
const upTo = (workouts: readonly SavedWorkout[], now: number) =>
  workouts.filter((w) => Date.parse(w.date) <= now + DAY_MS);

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
  const seen = upTo(workouts, now);
  const i = seen.findIndex((w) => w.exercise === exercise && w.plan);
  const from = seen[i];
  if (!from) return null;
  const plan = clampPlan(from.plan!);
  const sum = (f: (x: SavedSet) => number) =>
    from.sets.reduce((a, x) => a + f(x), 0);
  const advice = adviceAfter(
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
    seen.slice(i + 1),
    exercise,
    from.id
  );
  // It hurt in this very exercise: no target, whatever came after.
  if (!advice.plan) return { from, advice };
  // It hurt, and this exercise was not done to the end since: nothing is
  // added, and a plan above the exercise's own start goes back to it.
  if (painStands(seen, exercise)) {
    const asked = advice.kind === 'more' ? plan : advice.plan;
    const start = noMoreThan(asked, defaultPlan(def));
    if (!equalPlans(start, asked))
      return {
        from,
        advice: { kind: 'less', plan: start, reasons: ['painRestart'] },
      };
    if (advice.kind === 'more')
      return { from, advice: { kind: 'same', plan, reasons: ['painBefore'] } };
  }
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
  return painStands(upTo(workouts, now), def.id)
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

/** Interrupted workouts that wait for a decision; the oldest goes first. */
export const MAX_DRAFTS = 20;

/**
 * Workouts cut off before the person said whether to keep them: a call, a
 * reload or the next workout must not lose one silently. `store` is session
 * storage, so nothing outlives the tab unasked.
 */
export class DraftStore {
  constructor(private readonly store: () => KeyValueStore | null) {}

  /** Newest first. */
  read(): SavedWorkout[] {
    try {
      const raw = this.store()?.getItem(DRAFT_KEY) ?? null;
      const x: unknown = raw === null ? [] : JSON.parse(raw);
      return tidy(
        (Array.isArray(x) ? x : [x])
          .map(readWorkout)
          .filter((w): w is SavedWorkout => w !== null)
          // Nothing done is nothing to decide on, unless it hurt.
          .filter(worthKeeping)
      );
    } catch {
      return [];
    }
  }

  private put(list: readonly SavedWorkout[]): boolean {
    try {
      const s = this.store();
      if (!s) return false;
      if (list.length === 0) s.removeItem(DRAFT_KEY);
      else s.setItem(DRAFT_KEY, JSON.stringify(list.slice(0, MAX_DRAFTS)));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Adds a workout, or replaces the one with the same id. False when it
   * could not be written: the workout itself goes on.
   */
  write(w: SavedWorkout): boolean {
    return this.put(tidy([w, ...this.read()]));
  }

  /** One of them is decided. */
  drop(id: string): void {
    this.put(this.read().filter((w) => w.id !== id));
  }

  clear(): void {
    this.put([]);
  }
}
