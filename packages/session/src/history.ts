/**
 * Workouts kept on the device (R21, ADR-0035). Pure logic over any
 * key-value store, so that the page, the app and the tests share it.
 *
 * Rules: numbers only (no frames, no joints, no body data); nothing is
 * written unless the person asked to keep it; a damaged or full store never
 * breaks a workout and never loses what can still be read; deleting removes
 * every key this module ever wrote.
 */
import type { Effort, WorkoutPlan, WorkoutSummary } from './workout';
import {
  nextWorkout,
  reachedTarget,
  type Advice,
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

type HistoryFile = { version: 2; workouts: SavedWorkout[] };

export type LoadResult = {
  workouts: SavedWorkout[];
  /** Records that could not be read were put aside (DAMAGED_KEY). */
  damaged: boolean;
};
export type SaveResult = 'saved' | 'updated' | 'full' | 'unavailable';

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
  const sets = o.sets.map(readSet);
  if (sets.some((s) => s === null)) return null;
  return {
    id: typeof o.id === 'string' ? o.id : workoutId(at, o.exercise),
    date: o.date,
    exercise: o.exercise,
    source: o.source === 'manual' ? 'manual' : 'camera',
    end: o.end === 'early' || o.end === 'discomfort' ? o.end : 'done',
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
function tidy(list: readonly SavedWorkout[]): SavedWorkout[] {
  const by = new Map<string, SavedWorkout>();
  for (const w of list) if (!by.has(w.id)) by.set(w.id, w);
  return [...by.values()]
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, MAX_WORKOUTS);
}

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

  private parse(raw: string | null): { list: SavedWorkout[]; bad: boolean } {
    if (raw === null) return { list: [], bad: false };
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      return { list: [], bad: true };
    }
    const rows = Array.isArray(data)
      ? data
      : (data as Partial<HistoryFile> | null)?.workouts;
    if (!Array.isArray(rows)) return { list: [], bad: true };
    const list = rows.map(readWorkout);
    return {
      list: list.filter((x): x is SavedWorkout => x !== null),
      bad: list.some((x) => x === null),
    };
  }

  /**
   * Reads what is there. The old format is taken over once; anything that
   * cannot be read is set aside, never silently dropped.
   */
  load(): LoadResult {
    return this.use(
      (s) => {
        const raw = s.getItem(HISTORY_KEY);
        const oldRaw = s.getItem(OLD_HISTORY_KEY);
        const now = this.parse(raw);
        const old = this.parse(oldRaw);
        const workouts = tidy([...now.list, ...old.list]);
        const bad = now.bad || old.bad;
        if (bad || oldRaw !== null) {
          try {
            if (bad)
              s.setItem(
                DAMAGED_KEY,
                JSON.stringify([
                  ...damagedParts(s.getItem(DAMAGED_KEY)),
                  ...(now.bad ? [raw] : []),
                  ...(old.bad ? [oldRaw] : []),
                ])
              );
            this.write(s, workouts);
            s.removeItem(OLD_HISTORY_KEY);
          } catch {
            // No room to tidy up now: the old data stays where it is.
          }
        }
        return { workouts, damaged: s.getItem(DAMAGED_KEY) !== null };
      },
      { workouts: [], damaged: false }
    );
  }

  private write(s: KeyValueStore, workouts: SavedWorkout[]): void {
    const file: HistoryFile = { version: 2, workouts };
    s.setItem(HISTORY_KEY, JSON.stringify(file));
  }

  /** Saves a workout, or replaces the record with the same id. */
  save(w: SavedWorkout): SaveResult {
    let s: KeyValueStore | null;
    try {
      s = this.store();
    } catch {
      return 'unavailable';
    }
    if (!s) return 'unavailable';
    const { workouts } = this.load();
    const had = workouts.some((x) => x.id === w.id);
    try {
      this.write(s, tidy([w, ...workouts]));
      return had ? 'updated' : 'saved';
    } catch (e) {
      const name = (e as { name?: string } | null)?.name ?? '';
      return /quota/i.test(name) ? 'full' : 'unavailable';
    }
  }

  remove(id: string): SavedWorkout[] {
    const left = this.load().workouts.filter((w) => w.id !== id);
    this.use((s) => this.write(s, left), undefined);
    return left;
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
    const { workouts } = this.load();
    const damaged = this.use((s) => s.getItem(DAMAGED_KEY), null);
    return JSON.stringify(
      {
        app: 'gym-for-everyone',
        version: 2,
        workouts,
        ...(damaged ? { damaged } : {}),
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
    this.use((s) => s.setItem(KEEP_KEY, on ? 'yes' : 'no'), undefined);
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
    .map((w) => ({
      plan: w.plan!,
      end: w.end,
      reached: reachedTarget(w.plan!, w),
      efforts: w.sets.map((s) => s.effort),
    }));
}

/** After this long away the app suggests the same again, never more. */
export const LONG_AGO_MS = 14 * 24 * 3600 * 1000;

/**
 * The suggestion for the next workout of an exercise, from what is kept on
 * the device; null without a workout to go by.
 */
export function suggestionFor(
  workouts: readonly SavedWorkout[],
  exercise: string,
  now: number
): { from: SavedWorkout; advice: Advice } | null {
  const from = workouts.find((w) => w.exercise === exercise && w.plan);
  if (!from) return null;
  const sum = (f: (x: SavedSet) => number) =>
    from.sets.reduce((a, x) => a + f(x), 0);
  const advice = nextWorkout(
    from.plan!,
    {
      end: from.end,
      source: from.source,
      graded: from.sets.some((x) => x.goodForm !== null),
      counted: sum((x) => x.counted),
      assessed: sum((x) => x.assessed ?? x.counted),
      sets: from.sets,
    },
    pastOf(workouts, exercise, from.id)
  );
  if (advice.kind === 'more' && now - Date.parse(from.date) > LONG_AGO_MS)
    return {
      from,
      advice: { kind: 'same', plan: from.plan, reasons: ['longAgo'] },
    };
  return { from, advice };
}

/**
 * A workout in progress, rewritten after every set: a call, a reload or a
 * closed tab must not lose it silently. `store` is session storage unless
 * the person keeps their history, so nothing outlives the tab unasked.
 */
export class DraftStore {
  constructor(private readonly store: () => KeyValueStore | null) {}

  read(): SavedWorkout | null {
    try {
      const raw = this.store()?.getItem(DRAFT_KEY) ?? null;
      const w = raw === null ? null : readWorkout(JSON.parse(raw));
      return w && w.sets.length > 0 ? w : null;
    } catch {
      return null;
    }
  }

  write(w: SavedWorkout): void {
    try {
      this.store()?.setItem(DRAFT_KEY, JSON.stringify(w));
    } catch {
      // Full or blocked: the workout itself goes on.
    }
  }

  clear(): void {
    try {
      this.store()?.removeItem(DRAFT_KEY);
    } catch {
      // Nothing to clear.
    }
  }
}
