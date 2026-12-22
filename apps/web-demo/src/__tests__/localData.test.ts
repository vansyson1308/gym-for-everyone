/**
 * One record per workout, over two tabs (R21, ADR-0035): what the fourth
 * independent review broke. Two pages share the device's storage; each has
 * its own tab storage, and hears of the other's writes as a browser tells.
 */
import { describe, expect, it } from '@jest/globals';
import {
  HISTORY_KEY,
  KEEP_KEY,
  manualResult,
  summarizeWorkout,
  toSaved,
  type SavedWorkout,
} from '@gfe/session';
import { createLocalData } from '../lib/localData';

class Memory {
  readonly data = new Map<string, string>();
  room = Infinity;
  onWrite: (key: string, value: string | null) => void = () => {};
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (v.length > this.room)
      throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    if (this.data.get(k) === v) return;
    this.data.set(k, v);
    this.onWrite(k, v);
  }
  removeItem(k: string) {
    if (this.data.delete(k)) this.onWrite(k, null);
  }
}

/** Two open tabs of the page. */
function twoTabs() {
  const shared = new Memory();
  const page = () => {
    const tab = new Memory();
    const own = createLocalData(
      () => proxy,
      () => tab
    );
    const proxy = {
      get length() {
        return shared.length;
      },
      key: (i: number) => shared.key(i),
      getItem: (k: string) => shared.getItem(k),
      setItem: (k: string, v: string) => tell(own, () => shared.setItem(k, v)),
      removeItem: (k: string) => tell(own, () => shared.removeItem(k)),
    };
    return { own, tab };
  };
  /** A browser tells every tab but the one that wrote. */
  const tell = (from: unknown, write: () => void) => {
    const events: Array<[string, string | null]> = [];
    shared.onWrite = (k, v) => events.push([k, v]);
    write();
    for (const p of [a, b])
      if (p.own !== from) for (const e of events) p.own.onStorage(...e);
  };
  const a = page();
  const b = page();
  return { a: a.own, b: b.own, tabB: b.tab, shared };
}

const PLAN = { sets: 2, reps: 10, holdSec: null, restSec: 60 };
const workout = (
  day: number,
  sets: number[],
  over: Partial<SavedWorkout> = {}
): SavedWorkout => {
  const date = new Date(Date.UTC(2026, 11, day, 11)).toISOString();
  const s = summarizeWorkout(
    sets.map((n) => manualResult('rep', n, 1000)),
    'rep',
    { end: over.end ?? 'early' }
  );
  const exercise = over.exercise ?? 'squat';
  return {
    ...toSaved(`${date}#${exercise}`, date, exercise, PLAN, s),
    ...over,
  };
};
const ids = (list: readonly SavedWorkout[]) => list.map((w) => w.id);

describe('one record per workout, over two tabs', () => {
  it('"no" in one tab is not "delete everything" in the other', () => {
    const { a, b } = twoTabs();
    const cut = workout(1, [5]);
    const pain = workout(2, [], { end: 'discomfort' });
    expect(b.record(cut)).toBe('off');
    b.noteEnd(pain);
    a.choose(true);
    a.choose(false);
    expect(ids(b.drafts())).toEqual([cut.id]);
    expect(ids(b.recent())).toEqual([pain.id]);
  });

  it('deleting everything reaches the other tab, also with nothing kept', () => {
    const { a, b, tabB, shared } = twoTabs();
    const w = workout(1, [5]);
    b.record(w);
    b.noteEnd(workout(2, [], { end: 'discomfort' }));
    expect(a.clearAll()).toBe(true);
    expect(b.drafts()).toEqual([]);
    expect(b.recent()).toEqual([]);
    expect(shared.length + tabB.length).toBe(0);
    // The workout still on that screen does not write itself back.
    expect(b.record(workout(1, [5, 5]))).toBe('gone');
    expect(tabB.length).toBe(0);
  });

  it('a workout deleted in one tab stays deleted, until asked for', () => {
    const { a, b, shared } = twoTabs();
    b.choose(true);
    expect(b.record(workout(1, [5]))).toBe('saved');
    a.remove(workout(1, [5]).id);
    expect(b.isGone(workout(1, [5]).id)).toBe(true);
    const later = workout(1, [5, 6]);
    expect(b.record(later)).toBe('gone');
    expect(b.load().workouts).toEqual([]);
    expect(b.drafts()).toEqual([]);
    b.again(later.id);
    expect(b.record(later)).toBe('saved');
    // Deleted while this tab was asleep and heard nothing: the same.
    shared.data.delete(HISTORY_KEY);
    expect(b.record(workout(1, [5, 6, 7]))).toBe('gone');
  });

  it('no longer to be kept: the part already saved leaves the history', () => {
    const { a, b } = twoTabs();
    b.choose(true);
    b.record(workout(1, [5]));
    a.choose(false);
    const done = workout(1, [5, 6], { end: 'done' });
    expect(b.record(done)).toBe('off');
    expect(b.load().workouts).toEqual([]);
    expect(b.drafts()).toEqual([done]);
    b.close(done.id);
    expect(b.drafts()).toEqual([]);
    // Another tab's workouts are not this one's to take out.
    a.choose(true);
    a.record(workout(3, [4]));
    b.choose(false);
    b.record(workout(4, [4]));
    expect(ids(b.load().workouts)).toEqual([workout(3, [4]).id]);
  });
});

describe('one record per workout, in one tab', () => {
  it('storage full in the middle: the newest copy waits as a draft', () => {
    const { a, shared } = twoTabs();
    a.choose(true);
    a.record(workout(1, [5]));
    shared.room = 1;
    const pain = workout(1, [5], { end: 'discomfort' });
    expect(a.record(pain)).toBe('full');
    a.close(pain.id);
    expect(a.drafts()).toEqual([pain]);
    expect(a.recent()[0]!.end).toBe('discomfort');
    shared.room = Infinity;
    expect(a.record(pain)).toBe('updated');
    expect(a.drafts()).toEqual([]);
    expect(a.load().workouts).toEqual([pain]);
    // Let go: the older copy goes as well.
    shared.room = 1;
    a.record(workout(2, [5], { end: 'discomfort' }));
    shared.room = Infinity;
    a.dropDrafts();
    expect(ids(a.load().workouts)).toEqual([pain.id]);
  });

  it('a workout of nothing is not kept', () => {
    const { a, shared } = twoTabs();
    a.choose(true);
    expect(a.record(workout(1, [0]))).toBe('off');
    expect(shared.getItem(HISTORY_KEY)).toBeNull();
    expect(a.drafts()).toEqual([]);
  });

  it('nothing kept: a workout done to the end still answers the pain', () => {
    const { a } = twoTabs();
    const done = (day: number) => workout(day, [10, 10], { end: 'done' });
    // Nobody hurt: nothing kept, nothing remembered.
    a.noteEnd(done(1));
    expect(a.recent()).toEqual([]);
    a.noteEnd(workout(2, [], { end: 'discomfort' }));
    a.noteEnd(workout(3, [1]));
    a.noteEnd(done(4));
    expect(a.recent().map((w) => w.end)).toEqual(['done', 'discomfort']);
  });

  it('no room for "no": "yes" does not stay behind', () => {
    const { a, shared } = twoTabs();
    a.choose(true);
    a.choose(false);
    expect(shared.getItem(KEEP_KEY)).toBe('no');
    a.choose(true);
    shared.room = 0;
    a.choose(false);
    expect(shared.getItem(KEEP_KEY)).toBeNull();
  });
});
