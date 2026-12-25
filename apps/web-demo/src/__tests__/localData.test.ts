/**
 * One record per workout, over two tabs (R21, ADR-0035): what the fourth to
 * the seventh independent review broke. Two pages share the device's storage
 * and a clock; each has its own tab storage, and hears of the other's writes
 * as a browser tells: at once, or (`asleep`) not at all.
 */
import { describe, expect, it } from '@jest/globals';
import {
  adviceAfter,
  defaultPlan,
  DRAFT_KEY,
  KEEP_KEY,
  manualResult,
  painStands,
  startPlanFor,
  suggestionFor,
  summarizeWorkout,
  toSaved,
  WORKOUT_PREFIX,
  type Effort,
  type SavedWorkout,
} from '@gfe/session';
import { EXERCISES } from '../lib/content';
import { createLocalData } from '../lib/localData';

class Memory {
  readonly data = new Map<string, string>();
  room = Infinity;
  broken = false;
  /** Keys can be written, but the browser does not delete them. */
  stuck = false;
  onWrite: (key: string) => void = () => {};
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(k: string) {
    if (this.broken) throw new Error('not now');
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.broken) throw new Error('not now');
    if (v.length > this.room)
      throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    if (this.data.get(k) === v) return;
    this.data.set(k, v);
    this.onWrite(k);
  }
  removeItem(k: string) {
    if (this.stuck) throw new Error('not now');
    if (this.data.delete(k)) this.onWrite(k);
  }
}

type Page = { own: ReturnType<typeof createLocalData>; tab: Memory };

/** Two open tabs of the page; `open` opens one more, or one again. */
function twoTabs() {
  const shared = new Memory();
  const pages: Page[] = [];
  const clock = { day: 0 };
  const asleep = new Set<Page>();
  const others = (from: Page) =>
    pages.filter((p) => p !== from && !asleep.has(p));
  const open = (tab = new Memory(), instead?: Page): Page => {
    /** A browser tells every tab but the one that wrote. */
    const tell = (write: () => void) => {
      const keys: string[] = [];
      shared.onWrite = (k) => keys.push(k);
      write();
      for (const p of others(page))
        for (const k of keys) p.own.onStorage(k, shared.getItem(k));
    };
    const proxy = {
      get length() {
        return shared.length;
      },
      key: (i: number) => shared.key(i),
      getItem: (k: string) => shared.getItem(k),
      setItem: (k: string, v: string) => tell(() => shared.setItem(k, v)),
      removeItem: (k: string) => tell(() => shared.removeItem(k)),
    };
    const page: Page = {
      tab,
      own: createLocalData(
        () => proxy,
        () => tab,
        (at) => others(page).forEach((p) => p.own.onDeleted(at)),
        () => dayMs(clock.day),
        (w, shared) => others(page).forEach((p) => p.own.onPain(w, shared)),
        (id) => others(page).forEach((p) => p.own.onRemoved(id))
      ),
    };
    if (instead) pages.splice(pages.indexOf(instead), 1);
    pages.push(page);
    // As the module does when the page loads.
    ask(page);
    return page;
  };
  const ask = (page: Page) => others(page).forEach((p) => p.own.onAsk());
  const a = open();
  const b = open();
  const duplicatePage = (p: Page) => {
    const tab = new Memory();
    for (const [k, v] of p.tab.data) tab.data.set(k, v);
    return open(tab);
  };
  return {
    a: a.own,
    b: b.own,
    tabA: a.tab,
    tabB: b.tab,
    shared,
    clock,
    asleep,
    ask,
    pages: [a, b],
    pageA: a,
    pageB: b,
    /** The same tab after a reload: only its storage is left. */
    reload: (p: Page) => open(p.tab, p),
    /** Another page of the same tab. */
    sameTab: (p: Page) => open(p.tab),
    /** "Duplicate this tab": a copy of its storage as it is now. */
    duplicatePage,
    duplicate: (p: Page) => duplicatePage(p).own,
  };
}

const SQUAT = EXERCISES.squat!;
const dayMs = (day: number) => Date.UTC(2026, 11, day, 11);
const PLAN = { sets: 2, reps: 10, holdSec: null, restSec: 60 };
const workout = (
  day: number,
  sets: number[],
  over: Partial<SavedWorkout> = {}
): SavedWorkout => {
  const date = new Date(dayMs(day)).toISOString();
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
/** Without the number each one got, and the time at which its pain was told. */
const bare = (list: readonly SavedWorkout[]) =>
  list.map(({ order, hurtAt, ...w }) => {
    expect(order).toBeGreaterThan(0);
    expect(hurtAt !== undefined).toBe(w.end === 'discomfort');
    return w;
  });

describe('one record per workout, over two tabs', () => {
  it('"no" in one tab is not "delete everything" in the other', () => {
    const { a, b } = twoTabs();
    const cut = workout(1, [5]);
    const pain = workout(2, [], { end: 'discomfort' });
    expect(b.record(cut)).toBe('off');
    b.record(pain);
    b.close(pain.id);
    a.choose(true);
    a.choose(false);
    expect(ids(b.drafts())).toEqual([cut.id]);
    expect(ids(b.recent())).toEqual([pain.id]);
  });

  it('deleting everything reaches the other tab, also with nothing kept', () => {
    const { a, b, tabB, shared } = twoTabs();
    const w = workout(1, [5]);
    b.record(w);
    b.record(workout(2, [], { end: 'discomfort' }));
    b.close(workout(2, []).id);
    // Full to the last byte: the other tab hears of it all the same.
    shared.room = 0;
    expect(a.clearAll()).toBe(true);
    expect(b.drafts()).toEqual([]);
    expect(b.recent()).toEqual([]);
    expect(shared.length + tabB.length).toBe(0);
    // The workout still on that screen does not write itself back.
    expect(b.record({ ...w, end: 'done' })).toBe('gone');
    expect(tabB.length).toBe(0);
  });

  it('deleting the history leaves alone what was never in it', () => {
    const { a, b } = twoTabs();
    const cut = workout(1, [5]);
    const kept = workout(2, [6], { end: 'done' });
    const going = workout(3, [7]);
    a.record(cut);
    a.record(kept, true);
    b.record(going);
    expect(a.clearHistory()).toBe(true);
    expect(a.keep).toBeNull();
    expect(a.load().workouts).toEqual([]);
    expect(a.isGone(kept.id)).toBe(true);
    // Offered still, as "not saved yet", here and in the other tab.
    expect(bare(a.drafts())).toEqual([cut]);
    expect(bare(b.drafts())).toEqual([going]);
    expect(b.isGone(going.id)).toBe(false);
  });

  it('deleted in the middle: the sets done since then are not lost', () => {
    const { a, b, pages, reload } = twoTabs();
    b.choose(true);
    b.begin(workout(1, []).id);
    b.record(workout(1, [5]));
    a.clearHistory();
    expect(b.record(workout(1, [5]))).toBe('gone');
    // Not into the history again: nobody asked for that. But a reload of
    // the page finds them, as in any workout that is not kept.
    expect(b.record(workout(1, [5, 6]))).toBe('off');
    expect(b.isGone(workout(1, []).id)).toBe(false);
    expect(b.wants(workout(1, []).id)).toBe(false);
    expect(b.load().workouts).toEqual([]);
    expect(bare(reload(pages[1]!).own.drafts())).toEqual([workout(1, [5, 6])]);
  });

  it('deleted before its first set was done: not kept, not lost', () => {
    for (const how of ['clearHistory', 'clearAll'] as const) {
      const { a, b, shared, asleep, pageA } = twoTabs();
      a.choose(true);
      a.begin(workout(1, []).id);
      // Heard of at once, or only when it next looks.
      if (how === 'clearHistory') asleep.add(pageA);
      expect(b[how]()).toBe(true);
      expect(a.record(workout(1, [8]))).toBe('off');
      expect(shared.length).toBe(0);
      expect(a.wants(workout(1, []).id)).toBe(false);
      expect(bare(a.drafts())).toEqual([workout(1, [8])]);
      // The next one is not kept by the old choice either.
      a.begin(workout(2, []).id);
      expect(a.record(workout(2, [8]))).toBe('off');
    }
  });

  it('deleted, and kept anew in the other tab, before this one hears', () => {
    const { a, b, asleep, pageA } = twoTabs();
    a.choose(true);
    a.begin(workout(1, []).id);
    asleep.add(pageA);
    b.clearAll();
    b.choose(true);
    a.onDeleted();
    expect(a.record(workout(1, [8]))).toBe('off');
    expect(a.load().workouts).toEqual([]);
  });

  it('deleted while half a set was written: the whole set is not lost', () => {
    const { a, b, pages, reload } = twoTabs();
    b.choose(true);
    b.record(workout(1, [3]));
    a.clearHistory();
    expect(b.record(workout(1, [3]))).toBe('gone');
    expect(b.record(workout(1, [6]))).toBe('off');
    expect(bare(reload(pages[1]!).own.drafts())).toEqual([workout(1, [6])]);
  });

  it('the history deleted to make room: what did not fit still waits', () => {
    for (const end of ['done', 'discomfort'] as const) {
      const { a, b, shared, pageA, reload } = twoTabs();
      a.choose(true);
      a.record(workout(1, [5]));
      shared.room = 1;
      const whole = workout(1, [5, 6], { end });
      expect(a.record(whole)).toBe('full');
      shared.room = Infinity;
      // From the other tab, with the summary still open.
      b.clearHistory();
      expect(bare(a.drafts())).toEqual([whole]);
      // Nothing goes into the empty history by itself ...
      expect(a.wants(whole.id)).toBe(false);
      expect(a.record(whole)).toBe('off');
      expect(shared.length).toBe(0);
      // ... and closing the summary is no answer.
      a.close(whole.id);
      expect(bare(a.drafts())).toEqual([whole]);
      expect(a.recent().some((w) => w.end === 'discomfort')).toBe(
        end === 'discomfort'
      );
      const next = reload(pageA).own;
      expect(next.keepDrafts()).toBe('saved');
      expect(bare(next.load().workouts)).toEqual([whole]);
    }
  });

  it('a choice made in another tab is for the workouts after this one', () => {
    const { a, b } = twoTabs();
    const { id } = workout(1, []);
    a.begin(id);
    b.choose(true);
    expect(a.record(workout(1, [5]))).toBe('off');
    expect(a.wants(id)).toBe(false);
    expect(a.load().workouts).toEqual([]);
    a.begin(workout(2, []).id);
    b.choose(false);
    expect(a.record(workout(2, [5]))).toBe('saved');
  });

  it('a copy of the tab does not take pain back', () => {
    const { a, pageA, duplicate } = twoTabs();
    const done = workout(1, [18, 18], { end: 'done' });
    a.record(done);
    const copy = duplicate(pageA);
    const pain = { ...done, end: 'discomfort' as const };
    a.record(pain, true);
    expect(copy.keepDrafts()).toBe('saved');
    expect(bare(a.load().workouts)).toEqual([pain]);
    expect(copy.recent()[0]!.end).toBe('discomfort');
  });

  it('a copy of the tab reads the pain that the first one kept', () => {
    const { a, pageA, duplicate, clock } = twoTabs();
    const done = workout(1, [18, 18], { end: 'done' });
    a.record(done);
    const copy = duplicate(pageA);
    clock.day = 2;
    a.record({ ...done, end: 'discomfort' }, true);
    const kind = () =>
      suggestionFor(copy.recent(), SQUAT, dayMs(2))?.advice.kind;
    expect(kind()).toBe('rest');
    copy.dropDrafts();
    expect(kind()).toBe('rest');
  });

  it('pain told late is not answered by what was done before that', () => {
    const { a, b, clock } = twoTabs();
    const first = workout(1, [18, 18], { end: 'done' });
    const second = workout(2, [18, 18], { end: 'done' });
    a.record(first, true);
    // Kept or not: the tab that did it knows of it.
    b.record(second);
    clock.day = 3;
    a.record({ ...first, end: 'discomfort' });
    b.record({ ...second, plan: PLAN });
    for (const page of [a, b]) {
      expect(painStands(page.recent(), SQUAT, dayMs(3))).toBe(true);
      const s = suggestionFor(page.recent(), SQUAT, dayMs(3))!;
      expect(s.advice.kind).toBe('rest');
    }
    // Written again (an answer given): still the time when it was told.
    clock.day = 5;
    a.record({ ...first, end: 'discomfort' });
    b.record(workout(4, [10, 10], { end: 'done' }));
    expect(painStands(b.recent(), SQUAT, dayMs(5))).toBe(false);
  });

  it('what came later is known, also when the clock is wrong', () => {
    const { a, b, pageA, reload } = twoTabs();
    a.choose(true);
    a.record(workout(20, [5], { end: 'done' }));
    // The clock went back ten days.
    const pain = workout(10, [5], { end: 'discomfort' });
    b.record(pain);
    expect(ids(a.recent())).toEqual([pain.id, workout(20, []).id]);
    // Written again, by either tab or after a reload: the same place.
    const next = reload(pageA).own;
    next.record(workout(11, [5]));
    for (const page of [next, b]) {
      page.record({ ...pain, sets: [...pain.sets, ...pain.sets] });
      expect(ids(page.load().workouts)).toEqual([
        workout(11, []).id,
        pain.id,
        workout(20, []).id,
      ]);
    }
  });

  it('a workout deleted in one tab stays deleted, until asked for', () => {
    const { a, b, shared } = twoTabs();
    b.choose(true);
    expect(b.record(workout(1, [5]))).toBe('saved');
    a.remove(workout(1, [5]).id);
    expect(b.isGone(workout(1, [5]).id)).toBe(true);
    const later = workout(1, [5], { end: 'done' });
    expect(b.record(later)).toBe('gone');
    expect(b.load().workouts).toEqual([]);
    expect(b.drafts()).toEqual([]);
    b.again(later.id);
    expect(b.record(later, true)).toBe('saved');
    // Deleted while this tab was asleep and heard nothing: the same.
    shared.data.delete(WORKOUT_PREFIX + later.id);
    expect(b.record({ ...later, end: 'done' })).toBe('gone');
  });

  it('unticked: this workout leaves the history, whole, and no other', () => {
    const { a, b } = twoTabs();
    b.choose(true);
    a.record(workout(3, [4], { end: 'discomfort' }));
    b.record(workout(1, [5]));
    const done = workout(1, [5, 6], { end: 'done' });
    b.record(done);
    b.choose(false);
    expect(b.record(done, false)).toBe('off');
    expect(ids(b.load().workouts)).toEqual([workout(3, [4]).id]);
    expect(bare(b.drafts())).toEqual([done]);
    b.close(done.id);
    expect(b.drafts()).toEqual([]);
    // The other tab's own workout stays, and an answer given there later
    // still goes into its record.
    const more = workout(3, [4], { end: 'discomfort' });
    more.sets[0]!.effort = 'hard';
    expect(a.record(more)).toBe('saved');
    a.close(more.id);
    expect(bare(b.load().workouts)).toEqual([more]);
    expect(ids(b.recent())).toContain(more.id);
  });

  it('two tabs that save at the same moment both keep theirs', () => {
    const { a, b, shared } = twoTabs();
    a.choose(true);
    const set = shared.setItem.bind(shared);
    shared.setItem = (k, v) => {
      shared.setItem = set;
      b.record(workout(2, [7], { end: 'done' }));
      set(k, v);
    };
    a.record(workout(1, [5], { end: 'done' }));
    expect(ids(a.load().workouts)).toEqual([
      workout(2, [7]).id,
      workout(1, [5]).id,
    ]);
    expect(a.isGone(workout(1, [5]).id)).toBe(false);
    expect(b.isGone(workout(2, [7]).id)).toBe(false);
  });

  it('a duplicated tab does not harm what the first one kept', () => {
    for (const how of ['dropDrafts', 'keepDrafts'] as const) {
      const { a, pageA, duplicatePage, asleep } = twoTabs();
      a.record(workout(1, [3]));
      const page = duplicatePage(pageA);
      const copy = page.own;
      const done = workout(1, [3, 3, 3], { end: 'done' });
      expect(ids(copy.drafts())).toEqual([done.id]);
      // The copy has not heard yet that the first one kept it.
      asleep.add(page);
      a.record(done, true);
      expect(ids(copy.drafts())).toEqual([done.id]);
      copy[how]();
      expect(copy.drafts()).toEqual([]);
      expect(bare(copy.load().workouts)).toEqual([done]);
      expect(a.isGone(done.id)).toBe(false);
    }
  });

  it('kept in one tab: its duplicate does not ask about it any more', () => {
    const { a, pageA, duplicate } = twoTabs();
    const cut = workout(1, [3]);
    a.record(cut);
    const copy = duplicate(pageA);
    a.keepDrafts();
    expect(copy.drafts()).toEqual([]);
    // It shows that it is kept (R23), and answers given there go along.
    expect(copy.wants(cut.id)).toBe(true);
    copy.record(cut);
    expect(bare(a.load().workouts)).toEqual([cut]);
    const more = workout(1, [3, 3]);
    copy.record(more);
    expect(bare(a.load().workouts)).toEqual([more]);
    // Only a tick taken away there takes it out, for both.
    copy.record(more, false);
    expect(a.load().workouts).toEqual([]);
    expect(a.isGone(cut.id)).toBe(true);
    expect(bare(copy.drafts())).toEqual([more]);
  });

  // R23, second independent review.
  it('pain told in the tab whose workout its duplicate has kept', () => {
    const easy = workout(1, [14, 14], {
      end: 'done',
      plan: { sets: 2, reps: 14, holdSec: null, restSec: 60 },
    });
    for (const s of easy.sets) s.effort = 'easy';
    const hurt: SavedWorkout = { ...easy, end: 'discomfort' };
    for (const first of ['kept', 'pain'] as const)
      for (const heard of [true, false]) {
        const { a, b, pageA, duplicatePage, asleep, clock } = twoTabs();
        clock.day = 1;
        a.begin(easy.id);
        a.record(easy);
        const copy = duplicatePage(pageA);
        if (!heard) asleep.add(pageA);
        if (first === 'pain') a.record(hurt);
        copy.own.keepDrafts();
        if (heard) expect(a.wants(easy.id)).toBe(true);
        asleep.delete(pageA);
        if (!heard) a.onReturn();
        if (first === 'kept') a.record(hurt);
        // Any other tab, and this one, go by the pain.
        const at = [first, heard].join();
        expect([at, b.load().workouts[0]!.end]).toEqual([at, 'discomfort']);
        for (const own of [a, b, copy.own])
          expect(
            suggestionFor(own.recent(), SQUAT, dayMs(2))!.advice.kind
          ).toBe('rest');
      }
  });

  it('pain stays known in both, wherever its workout is unticked', () => {
    const hurt = workout(1, [5], { end: 'discomfort' });
    const stands = (own: Page['own']) =>
      painStands(own.recent(), SQUAT, dayMs(2));
    // A duplicate, which has its own copy.
    const { a, pageA, duplicate } = twoTabs();
    a.record(hurt);
    const copy = duplicate(pageA);
    for (const on of [true, false]) {
      a.choose(on);
      a.record(hurt, on);
    }
    expect([a, copy].map(stands)).toEqual([true, true]);
    // But nobody is asked again about what was answered.
    expect(copy.drafts()).toEqual([]);
    // Deleting everything is for all of it.
    a.clearAll();
    expect([a, copy].map(stands)).toEqual([false, false]);
  });

  it('unticked: a tab that only read of the pain goes on knowing it', () => {
    const { a, b, pageB, duplicate, pageA, reload } = twoTabs();
    a.choose(true);
    const big = { sets: 3, reps: 15, holdSec: null, restSec: 60 };
    a.record(workout(1, [15, 15, 15], { end: 'done', plan: big }));
    const pain = workout(2, [5], { end: 'discomfort', plan: big });
    a.record(pain);
    const copy = duplicate(pageA);
    const now = dayMs(3);
    const plans = () =>
      [a, b, copy].map((x) => startPlanFor(SQUAT, x.recent(), now));
    const start = defaultPlan(SQUAT);
    expect(plans()).toEqual([start, start, start]);
    a.record(pain, false);
    a.close(pain.id);
    expect(plans()).toEqual([start, start, start]);
    expect(startPlanFor(SQUAT, reload(pageB).own.recent(), now)).toEqual(start);
    // Nobody is asked about it, and nothing of it is in the history.
    expect([b, copy].flatMap((x) => x.drafts())).toEqual([]);
    expect(b.load().workouts).toHaveLength(1);
  });

  it('unticked before the others looked, while they slept, or were not there', () => {
    const big = { sets: 3, reps: 15, holdSec: null, restSec: 60 };
    const start = defaultPlan(SQUAT);
    const plan = (own: Page['own']) => startPlanFor(SQUAT, own.recent(), now);
    const now = dayMs(3);
    for (const room of [true, false])
      for (const sleeps of [true, false]) {
        const t = twoTabs();
        const { a, b, pageA, pageB, tabB, shared, asleep, ask } = t;
        a.choose(true);
        a.record(workout(1, [15, 15, 15], { end: 'done', plan: big }));
        a.record(workout(2, [5], { plan: big }));
        expect(plan(b)).toEqual(big);
        if (sleeps) asleep.add(pageB);
        const pain = workout(2, [5], { end: 'discomfort', plan: big });
        if (!room) shared.room = 1;
        expect(a.record(pain)).toBe(room ? 'saved' : 'full');
        a.record(pain, false);
        a.close(pain.id);
        if (sleeps) {
          asleep.delete(pageB);
          b.onReturn();
          ask(pageB);
        }
        expect(plan(b)).toEqual(start);
        expect(tabB.getItem(DRAFT_KEY)).toContain('discomfort');
        // The tab with the pain loaded again still tells it to a new one.
        t.reload(pageA);
        const late = t.sameTab({ tab: new Memory(), own: a });
        expect(plan(late.own)).toEqual(start);
        expect(late.own.drafts()).toEqual([]);
        expect(late.own.load().workouts).toHaveLength(1);
      }
  });

  it('to be kept, but the device was full from the start: all are told', () => {
    const { a, b, shared, sameTab } = twoTabs();
    a.choose(true);
    shared.room = 1;
    const pain = workout(2, [5], { end: 'discomfort' });
    expect(a.record(pain)).toBe('full');
    const late = sameTab({ tab: new Memory(), own: a }).own;
    for (const x of [b, late]) expect(x.recent()).toMatchObject([pain]);
    a.record(pain, false);
    for (const x of [a, b, late]) expect(x.recent()).toMatchObject([pain]);
  });

  it('everything deleted while a tab was away: it does not bring pain back', () => {
    const t = twoTabs();
    const { a, b, pageB, clock, asleep } = t;
    a.choose(true);
    const pain = workout(2, [5], { end: 'discomfort' });
    clock.day = 2;
    b.record(pain, true);
    b.record(pain, false);
    b.close(pain.id);
    // Another site in that tab, and "delete everything" in this one.
    asleep.add(pageB);
    clock.day = 3;
    expect(a.clearAll()).toBe(true);
    clock.day = 4;
    asleep.delete(pageB);
    const back = t.reload(pageB);
    const late = t.sameTab({ tab: new Memory(), own: a });
    for (const x of [a, back.own, late.own]) expect(x.recent()).toEqual([]);
    expect(back.tab.getItem(DRAFT_KEY) ?? '').not.toContain('discomfort');
    // What hurts afterwards is told as before, also to a tab that asks.
    const next = workout(5, [5], { end: 'discomfort' });
    clock.day = 5;
    back.own.record(next, true);
    back.own.record(next, false);
    clock.day = 6;
    for (const x of [a, late.own, t.sameTab({ tab: new Memory(), own: a }).own])
      expect(x.recent()).toMatchObject([next]);
  });

  it('deleted and then kept anew: a tab that asks does not undo that', () => {
    const t = twoTabs();
    const { a, b } = t;
    a.choose(true);
    const pain = workout(2, [5], { end: 'discomfort' });
    a.record(pain, true);
    expect(b.remove(pain.id)).toBe(true);
    // Its summary is still on this screen: the box again, and out of it.
    a.again(pain.id);
    a.record(pain, true);
    a.choose(false);
    a.record(pain, false);
    a.close(pain.id);
    const late = t.sameTab({ tab: new Memory(), own: b }).own;
    for (const x of [a, b, late]) expect(x.recent()).toMatchObject([pain]);
  });

  it('never kept: no other tab is told, also when it asks', () => {
    const { a, b, ask, pageB } = twoTabs();
    a.record(workout(2, [5], { end: 'discomfort' }));
    ask(pageB);
    expect(b.recent()).toEqual([]);
    // Kept, then deleted for good: nobody tells of it, either.
    a.record(workout(3, [5], { end: 'discomfort' }), true);
    expect(a.remove(workout(3, []).id)).toBe(true);
    ask(pageB);
    expect(b.recent()).toEqual([]);
  });

  it('deleted: a tab that only read of the pain forgets it, too', () => {
    const { a, b, pageA, tabB, duplicatePage } = twoTabs();
    a.choose(true);
    const pain = workout(2, [5], { end: 'discomfort' });
    a.record(pain);
    const copy = duplicatePage(pageA);
    expect(b.recent()).toHaveLength(1);
    expect(copy.own.recent()).toHaveLength(1);
    a.remove(pain.id);
    for (const x of [a, b, copy.own]) expect(x.recent()).toEqual([]);
    for (const tab of [tabB, copy.tab])
      expect(tab.getItem(DRAFT_KEY) ?? '').not.toContain(pain.id);
  });

  it('a duplicate that keeps its older copy keeps the pain with it', () => {
    const { a, b, pageA, duplicatePage, pages, shared } = twoTabs();
    a.record(workout(1, [5]));
    const copy = duplicatePage(pageA).own;
    // Not kept there, and that tab is closed.
    a.record(workout(1, [5], { end: 'discomfort' }), false);
    pages.splice(0, 1);
    // An answer given in the duplicate does not take it back, either.
    copy.record(workout(1, [5, 5], { end: 'done' }));
    expect(copy.keepDrafts()).toBe('saved');
    expect(b.load().workouts[0]).toMatchObject({ end: 'discomfort' });
    // The device is full: the other tab hears what could not be written.
    copy.record(workout(3, [5, 5]), true);
    shared.room = 1;
    copy.record(workout(3, [5, 5], { end: 'discomfort' }), true);
    expect(b.recent()[0]).toMatchObject({ end: 'discomfort' });
    // Of a workout it does not know it takes no copy.
    const [own] = [b.recent().length];
    copy.record(workout(4, [5], { end: 'discomfort' }), false);
    expect(b.recent()).toHaveLength(own);
  });

  it('a choice made after deleting everything does not hide the deletion', () => {
    const { a, b, asleep, pageA } = twoTabs();
    b.choose(true);
    a.begin(workout(1, []).id);
    // This tab stands still meanwhile, and hears of it all later.
    asleep.add(pageA);
    b.clearHistory();
    b.choose(false);
    a.onStorage(KEEP_KEY, null);
    a.onStorage(KEEP_KEY, 'no');
    a.record(workout(1, [5, 5], { end: 'done' }));
    expect(a.load().workouts).toEqual([]);
    expect(a.drafts()).toHaveLength(1);
  });

  it('deleted: an unsaved newer copy goes too, also after a reload', () => {
    const { a, b, shared, asleep, pageA, reload } = twoTabs();
    a.choose(true);
    a.record(workout(1, [5]));
    shared.room = 1;
    expect(a.record(workout(1, [5, 6]))).toBe('full');
    shared.room = Infinity;
    // The tab is on another site meanwhile, and hears nothing.
    asleep.add(pageA);
    b.remove(workout(1, []).id);
    expect(reload(pageA).own.drafts()).toEqual([]);
  });
});

/** R23: the browser keeps a page as it was left, and "Back" shows it again. */
describe('a page that "Back" brings back', () => {
  /** An earlier page of the tab, and the one opened after it. */
  const backAndForth = (before: (own: Page['own']) => void) => {
    const tabs = twoTabs();
    const early = tabs.pageA;
    early.own.recent();
    before(early.own);
    tabs.asleep.add(early);
    const late = tabs.sameTab(early).own;
    return {
      ...tabs,
      early: early.own,
      late,
      /** "Back": the late page goes, the early one is there as it was. */
      back() {
        tabs.asleep.delete(early);
        early.own.onReturn();
      },
    };
  };
  const EASY = { sets: 4, reps: 16, holdSec: null, restSec: 45 };
  const easy = (day: number) => {
    const w = workout(day, [16, 16, 16, 16], { end: 'done', plan: EASY });
    for (const s of w.sets) s.effort = 'easy';
    return w;
  };

  it('knows of the pain told on the later page, and never writes over it', () => {
    const { early, late, clock, tabA, back } = backAndForth((own) => {
      own.record(easy(1), true);
      own.choose(false);
    });
    const kind = () =>
      suggestionFor(early.recent(), SQUAT, dayMs(clock.day))?.advice.kind;
    clock.day = 2;
    expect(kind()).toBe('more');
    const pain = workout(2, [], { end: 'discomfort' });
    late.record(pain);
    late.close(pain.id);
    // Leaving the early page writes: before anybody told it that it is back.
    const going = workout(3, [5]);
    early.record(going);
    back();
    expect(ids(early.recent())).toContain(pain.id);
    expect(kind()).not.toBe('more');
    expect(painStands(early.recent(), SQUAT, dayMs(4))).toBe(true);
    early.record(workout(4, [5]));
    expect(tabA.getItem(DRAFT_KEY)).toContain(pain.id);
  });

  it('offers what was cut off on the later page', () => {
    const { early, late, back } = backAndForth(() => {});
    const cut = workout(1, [5]);
    late.record(cut);
    back();
    expect(bare(early.drafts())).toEqual([cut]);
    // And the choice and the history of the later page.
    late.choose(true);
    late.keepDrafts();
    back();
    expect(early.drafts()).toEqual([]);
    expect(bare(early.load().workouts)).toEqual([cut]);
    expect(early.keep).toBe(true);
  });

  it('deleted later on, with "no" chosen since: nothing is kept', () => {
    const { early, late, back } = backAndForth((own) => {
      own.choose(true);
      own.begin(workout(3, []).id);
    });
    late.record(workout(1, [5]), false);
    late.clearHistory();
    late.keepDrafts();
    back();
    const done = workout(3, [5, 5], { end: 'done' });
    expect(early.wants(done.id)).toBe(false);
    early.record(done);
    expect(ids(early.load().workouts)).toEqual([workout(1, []).id]);
    // Not lost, either: it waits for an answer.
    expect(ids(early.drafts())).toEqual([done.id]);
  });

  it('unticked on one page, it waits on the other, pain and all', () => {
    for (const end of ['done', 'discomfort'] as const) {
      const w = workout(1, [5, 5], { end });
      const { early, late, back } = backAndForth((own) => own.record(w));
      // The later page keeps it; "Back": there it is unticked; "Forward".
      late.keepDrafts();
      back();
      early.record(w, false);
      late.onReturn();
      expect(late.load().workouts).toEqual([]);
      expect(ids(late.drafts())).toEqual([w.id]);
      expect(painStands(late.recent(), SQUAT, dayMs(2))).toBe(
        end === 'discomfort'
      );
    }
  });

  it('what the later page deleted can be kept again, when asked for', () => {
    const done = workout(1, [5, 5], { end: 'done' });
    const { early, late, back } = backAndForth((own) => {
      own.record(done, true);
    });
    late.remove(done.id);
    back();
    // It goes on in the page before the later one.
    const more = workout(1, [5, 5, 5], { end: 'done' });
    early.record(more);
    expect(ids(early.drafts())).toEqual([done.id]);
    expect(early.keepDrafts()).toBe('saved');
    expect(bare(early.load().workouts)).toEqual([more]);
    expect(early.drafts()).toEqual([]);
  });

  it('does not write again what the later page deleted', () => {
    for (const kept of [true, false])
      for (const how of ['clearAll', 'remove'] as const) {
        if (!kept && how === 'remove') continue;
        const done = workout(1, [5, 5], { end: 'done' });
        const { early, late, back } = backAndForth((own) => {
          own.record(done, kept);
        });
        late[how](done.id);
        back();
        expect(early.isGone(done.id)).toBe(true);
        expect(early.record(done)).toBe('gone');
        expect(early.load().workouts).toEqual([]);
        expect(early.drafts()).toEqual([]);
      }
  });
});

/**
 * R23: a workout that waits in one tab gets its number there, and the other
 * tab counts on without it. Kept later on, it is not the last one done.
 */
describe('a workout that joins the history late', () => {
  const FULL = { sets: 2, reps: 8, holdSec: null, restSec: 60 };
  const with_ = (day: number, reps: number, effort: 'easy' | 'hard') => {
    const w = workout(day, [reps, reps], { end: 'done', plan: FULL });
    for (const s of w.sets) s.effort = effort;
    return w;
  };

  it('stands where the clock puts it among those of another tab', () => {
    for (const waiting of [1, 2, 3])
      for (const after of ['now', 'after a reload'] as const) {
        const { a, b, clock, pageA, reload } = twoTabs();
        for (let d = 1; d <= waiting; d++) a.record(with_(d, 8, 'easy'));
        b.record(with_(4, 3, 'hard'), true);
        b.record(with_(5, 3, 'hard'), true);
        clock.day = 6;
        const own = after === 'now' ? a : reload(pageA).own;
        own.keepDrafts();
        const days = own
          .load()
          .workouts.map((w) => (Date.parse(w.date) - dayMs(0)) / 86_400_000);
        expect(days).toEqual([...days].sort((x, y) => y - x));
        expect(days[0]).toBe(5);
        const s = suggestionFor(own.recent(), SQUAT, dayMs(6))!;
        expect(s.from.date).toBe(new Date(dayMs(5)).toISOString());
        expect(s.advice.kind).not.toBe('more');
      }
  });

  it('begun after those of another tab, it is the last one', () => {
    const { a, b } = twoTabs();
    a.record(with_(1, 8, 'easy'));
    for (const d of [2, 3, 4]) b.record(with_(d, 8, 'easy'), true);
    a.record(with_(5, 3, 'hard'), true);
    expect(ids(a.load().workouts)[0]).toBe(workout(5, []).id);
  });

  it('begun before one of the other tab, kept from its first set', () => {
    const { a, b } = twoTabs();
    a.choose(true);
    a.begin(with_(1, 8, 'easy').id);
    b.record(with_(2, 3, 'hard'));
    b.record(with_(3, 3, 'hard'));
    a.record(with_(1, 8, 'easy'));
    expect(ids(a.load().workouts)).toEqual(
      [3, 2, 1].map((d) => workout(d, []).id)
    );
  });

  it('in one tab, a clock set back changes nothing', () => {
    const { a, b } = twoTabs();
    b.record(with_(3, 8, 'easy'), true);
    a.record(with_(9, 8, 'easy'));
    a.record(with_(1, 3, 'hard'));
    a.keepDrafts();
    expect(ids(a.load().workouts)[0]).toBe(workout(1, []).id);
  });
});

describe('"keep" on the choose screen', () => {
  it('keeps what it shows, and is no word about later workouts', () => {
    for (const choice of [null, false, true]) {
      const { a } = twoTabs();
      if (choice !== null) a.choose(choice);
      a.begin(workout(1, []).id);
      a.record(workout(1, [5]), false);
      expect(a.keepDrafts()).toBe('saved');
      expect(ids(a.load().workouts)).toEqual([workout(1, []).id]);
      expect(a.wants(workout(2, []).id)).toBe(choice === true);
      expect(a.isGone(workout(1, []).id)).toBe(false);
    }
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
    expect(bare(a.drafts())).toEqual([pain]);
    expect(a.recent()[0]!.end).toBe('discomfort');
    shared.room = Infinity;
    expect(a.keepDrafts()).toBe('saved');
    expect(a.drafts()).toEqual([]);
    expect(bare(a.load().workouts)).toEqual([pain]);
  });

  it('"no room" on the first tick: the workout waits all the same', () => {
    const { a, shared } = twoTabs();
    const done = workout(1, [5, 5], { end: 'done' });
    a.record(done);
    shared.room = 0;
    expect(a.choose(true)).toBe('full');
    expect(a.record(done, true)).toBe('full');
    a.close(done.id);
    expect(bare(a.drafts())).toEqual([done]);
    expect(a.keepDrafts()).toBe('full');
    // Unticked again, it is only this tab's and goes with its summary.
    a.record(done, false);
    a.close(done.id);
    expect(a.drafts()).toEqual([]);
  });

  it('a storage that cannot be read for a moment deleted nothing', () => {
    const { a, shared } = twoTabs();
    a.choose(true);
    a.record(workout(1, [3]));
    shared.broken = true;
    expect(a.record(workout(1, [3, 3]))).toBe('unavailable');
    expect(a.isGone(workout(1, []).id)).toBe(false);
    expect(bare(a.drafts())).toEqual([workout(1, [3, 3])]);
    expect(a.load().unavailable).toBe(true);
    shared.broken = false;
    expect(a.record(workout(1, [3, 3, 3]))).toBe('saved');
    expect(bare(a.load().workouts)).toEqual([workout(1, [3, 3, 3])]);
    expect(a.drafts()).toEqual([]);
    // Its text got broken: the next set writes it whole again.
    shared.data.set(WORKOUT_PREFIX + workout(1, []).id, '{"da');
    expect(a.record(workout(1, [3, 3, 3, 3]))).toBe('saved');
    expect(bare(a.load().workouts)).toEqual([workout(1, [3, 3, 3, 3])]);
    expect(a.load().damaged).toBe(false);
  });

  it('begun while nothing could be read: its number comes later', () => {
    const { a, shared } = twoTabs();
    a.choose(true);
    a.record(workout(1, [5], { end: 'done' }));
    a.record(workout(2, [5], { end: 'done' }));
    const { a: fresh, shared: other } = twoTabs();
    for (const [k, v] of shared.data) other.data.set(k, v);
    other.broken = true;
    expect(fresh.record(workout(3, [5]), true)).toBe('unavailable');
    other.broken = false;
    fresh.record(workout(3, [5, 5]));
    expect(fresh.load().workouts.map((w) => w.order)).toEqual([3, 2, 1]);
  });

  it('unticked, and the browser does not delete: it says so', () => {
    const { a, shared } = twoTabs();
    const done = workout(1, [5], { end: 'done' });
    a.record(done, true);
    shared.stuck = true;
    expect(a.record(done, false)).toBe('stuck');
    // The box shows what is true: it is still in the history.
    expect(a.wants(done.id)).toBe(true);
    expect(a.load().workouts).toHaveLength(1);
    shared.stuck = false;
    expect(a.record(done, false)).toBe('off');
    expect(a.load().workouts).toEqual([]);
  });

  it('a workout of nothing is not kept', () => {
    const { a, shared } = twoTabs();
    a.choose(true);
    expect(a.record(workout(1, [0]))).toBe('off');
    expect([...shared.data.keys()]).toEqual([KEEP_KEY]);
    expect(a.drafts()).toEqual([]);
  });

  it('nothing kept: a workout done to the end still answers the pain', () => {
    const { a, pageA, reload } = twoTabs();
    const does = (w: SavedWorkout) => {
      a.record(w);
      a.close(w.id);
    };
    const done = (day: number) => workout(day, [10, 10], { end: 'done' });
    // Nobody hurt: nothing kept, nothing remembered.
    does(done(1));
    expect(a.recent()).toEqual([]);
    expect(pageA.tab.length).toBe(0);
    does(workout(2, [], { end: 'discomfort' }));
    does(workout(3, [1]));
    does(done(4));
    // All since the pain, the one stopped early as well: the summary went by
    // it, so the choose screen does too (R23).
    expect(a.recent().map((w) => w.end)).toEqual([
      'done',
      'early',
      'discomfort',
    ]);
    expect(a.drafts()).toEqual([]);
    // As long as the tab is open: a reload is not its end.
    expect(reload(pageA).own.recent()).toEqual(a.recent());
  });

  it('let go: a workout from before the pain is not remembered', () => {
    const { a, pageA, reload } = twoTabs();
    a.record(workout(1, [10, 10], { end: 'done', exercise: 'pushup' }));
    a.record(workout(2, [], { end: 'discomfort' }));
    const later = reload(pageA).own;
    expect(later.drafts()).toHaveLength(2);
    later.dropDrafts();
    expect(later.recent().map((w) => w.end)).toEqual(['discomfort']);
    expect(pageA.tab.getItem(DRAFT_KEY)).not.toMatch(/pushup/);
  });

  it('after pain, both screens say the same with nothing kept', () => {
    const { a } = twoTabs();
    a.record(workout(1, [3], { end: 'discomfort' }));
    a.close(workout(1, []).id);
    const say = (w: SavedWorkout) => {
      a.record(w);
      const now = dayMs(10);
      const read = () => suggestionFor(a.recent(), SQUAT, now)!.advice;
      const summary = adviceAfter(
        w.plan!,
        { ...w, graded: false, counted: 0, assessed: 0, goodForm: 0 },
        a.recent(),
        SQUAT,
        w.id,
        now
      );
      a.close(w.id);
      expect(read()).toEqual(summary);
      return summary;
    };
    const felt = (w: SavedWorkout, effort: Effort): SavedWorkout => ({
      ...w,
      sets: w.sets.map((x) => ({ ...x, effort })),
    });
    say(felt(workout(2, [10, 10], { end: 'done' }), 'easy'));
    expect(say(felt(workout(3, [10, 10], { end: 'done' }), 'easy')).kind).toBe(
      'more'
    );
    expect(say(felt(workout(4, [4]), 'hard')).kind).toBe('less');
  });

  it('pain is remembered when its draft is let go, or its record gone', () => {
    const { a, b, pageA, reload } = twoTabs();
    const pain = workout(2, [], { end: 'discomfort' });
    a.record(workout(1, [5]));
    a.record(pain);
    const later = reload(pageA).own;
    expect(later.drafts()).toHaveLength(2);
    later.dropDrafts();
    expect(later.drafts()).toEqual([]);
    expect(bare(later.recent())).toEqual([pain]);
    expect(bare(reload(pageA).own.recent())).toEqual([pain]);
    // Deleted in the other tab, and then it hurt: that is news.
    b.choose(true);
    b.record(workout(3, [5]));
    a.remove(workout(3, []).id);
    const since = workout(3, [5], { end: 'discomfort' });
    expect(b.record(since)).toBe('gone');
    expect(b.load().workouts).toEqual([]);
    expect(b.drafts()).toEqual([]);
    expect(bare(b.recent())).toEqual([since]);
  });

  it('no room for the choice: this workout goes by its own box', () => {
    const { a, b, shared } = twoTabs();
    a.choose(true);
    for (const day of [1, 2]) a.begin(workout(day, []).id);
    a.record(workout(1, [5]));
    shared.room = 0;
    // "No" in the other tab leaves no choice at all. What is being kept
    // here stays in the history.
    expect(b.choose(false)).toBe('full');
    shared.room = Infinity;
    expect(a.record(workout(1, [5, 6]))).toBe('saved');
    // Unticked and ticked again without room: ticked, and it says "full".
    shared.room = 0;
    const done = workout(2, [5], { end: 'done' });
    for (const on of [false, true]) {
      a.choose(on);
      expect(a.record(done, on)).toBe(on ? 'full' : 'off');
      expect(bare(a.drafts())).toEqual([done]);
      expect(a.wants(done.id)).toBe(on);
    }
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

/**
 * Any order of things people can do in two tabs, against a model that is
 * nothing but a few sets: what is kept, what waits in each tab, what hurt and
 * is known in each tab, and the choice for the next workout.
 */
describe('any order of things, over two tabs', () => {
  type Tab = {
    page: Page;
    /** The workout on the screen, and its box once it has ended. */
    now: SavedWorkout | null;
    box: boolean | null;
    /** Whether that workout is to be kept: from its first set. */
    keep: boolean;
    waits: Map<string, SavedWorkout>;
    pain: Map<string, SavedWorkout>;
  };
  const show = (list: Iterable<SavedWorkout>) =>
    [...list].map((w) => `${w.id} ${w.end} ${w.sets.length}`).sort();

  function run(seed: number, steps: number): string[] {
    let x = (seed * 7919) % 2147483647;
    const dice = (n: number) => {
      x = (x * 48271) % 2147483647;
      return Math.floor((x / 2147483647) * n);
    };
    const { pages, reload } = twoTabs();
    const tabs = pages.map<Tab>((page) => ({
      page,
      now: null,
      box: null,
      keep: false,
      waits: new Map(),
      pain: new Map(),
    }));
    const kept = new Map<string, SavedWorkout>();
    /** Deleted, with the sets it had by then. */
    const gone = new Map<string, number>();
    let choice: boolean | null = null;
    let day = 0;
    const log: string[] = [];

    const put = (t: Tab, w: SavedWorkout, keep: boolean) => {
      if (w.sets.length > (gone.get(w.id) ?? Infinity)) gone.delete(w.id);
      t.pain.delete(w.id);
      // Out of the history by its box: every tab had read of the pain there.
      const was = kept.get(w.id);
      if (!keep && was?.end === 'discomfort')
        for (const o of tabs) if (o !== t) o.pain.set(w.id, was);
      if (gone.has(w.id)) {
        if (w.end === 'discomfort') t.pain.set(w.id, w);
        return;
      }
      (keep ? kept : t.waits).set(w.id, w);
      (keep ? t.waits : kept).delete(w.id);
    };
    /** Everything of it that some tab shows or remembers goes, too. */
    const lose = (w: SavedWorkout) => {
      gone.set(w.id, w.sets.length);
      kept.delete(w.id);
      for (const t of tabs) {
        t.waits.delete(w.id);
        t.pain.delete(w.id);
        if (t.now?.id === w.id) t.keep = false;
      }
    };
    const decide = (t: Tab, id: string) => {
      const w = t.waits.get(id);
      t.waits.delete(id);
      if (w?.end === 'discomfort') t.pain.set(id, w);
    };

    /** The choice is gone: it does not speak for a first set in progress. */
    const unchoose = () => {
      choice = null;
      for (const t of tabs) if (t.now?.sets.length === 0) t.keep = false;
    };

    const things: Record<string, (t: Tab) => void> = {
      begin(t) {
        if (t.now) return;
        t.now = workout(++day, []);
        t.keep = choice === true;
        t.page.own.begin(t.now.id);
      },
      set(t) {
        if (t.box !== null) return;
        const n = (t.now?.sets.length ?? 0) + 1;
        if (!t.now) {
          // Without a word beforehand: the same.
          t.now = workout(++day, []);
          t.keep = choice === true;
        }
        t.now = { ...workout(1, Array(n).fill(5)), ...ref(t.now) };
        t.page.own.record(t.now);
        put(t, t.now, t.keep);
      },
      end(t) {
        if (!t.now?.sets.length || t.box !== null) return;
        t.now = { ...t.now, end: dice(3) ? 'done' : 'discomfort' };
        t.box = t.keep;
        expect(t.page.own.wants(t.now.id)).toBe(t.box);
        t.page.own.record(t.now);
        put(t, t.now, t.box);
      },
      box(t) {
        if (!t.now || t.box === null) return;
        t.box = !(t.box && !gone.has(t.now.id));
        choice = t.keep = t.box;
        t.page.own.choose(t.box);
        if (t.box) {
          gone.delete(t.now.id);
          t.page.own.again(t.now.id);
        }
        t.page.own.record(t.now, t.box);
        put(t, t.now, t.box);
      },
      close(t) {
        if (!t.now || t.box === null) return;
        t.page.own.close(t.now.id);
        decide(t, t.now.id);
        t.now = t.box = null;
      },
      reload(t) {
        t.page = reload(t.page);
        t.now = t.box = null;
      },
      remove(t) {
        const id = [...kept.keys()][dice(kept.size + 1)];
        if (!id) return;
        expect(t.page.own.remove(id)).toBe(true);
        lose(kept.get(id)!);
      },
      clearHistory(t) {
        if (dice(4)) return;
        expect(t.page.own.clearHistory()).toBe(true);
        for (const w of [...kept.values()]) lose(w);
        unchoose();
      },
      keepDrafts(t) {
        if (t.now || t.waits.size === 0) return;
        choice = true;
        t.page.own.choose(true);
        expect(t.page.own.keepDrafts()).toBe('saved');
        for (const [id, w] of t.waits) kept.set(id, w);
        t.waits.clear();
      },
      dropDrafts(t) {
        if (t.now) return;
        t.page.own.dropDrafts();
        for (const id of [...t.waits.keys()]) decide(t, id);
      },
      clear(t) {
        if (dice(4)) return;
        expect(t.page.own.clearAll()).toBe(true);
        for (const w of [...kept.values()]) lose(w);
        for (const o of tabs) {
          for (const w of [...o.waits.values()]) lose(w);
          o.pain.clear();
        }
        unchoose();
      },
    };
    const names = Object.keys(things);
    const often = ['set', 'set', 'end', 'end', 'box'];
    for (let i = 0; i < steps; i++) {
      const k = dice(2);
      const all = [...names, ...often];
      const what = all[dice(all.length)]!;
      log.push(`${'AB'[k]} ${what}`);
      things[what]!(tabs[k]!);
      // Kept (again): the history has it, for every tab.
      for (const t of tabs) for (const id of kept.keys()) t.pain.delete(id);
      for (const [j, t] of tabs.entries()) {
        const own = t.page.own;
        const at = `seed ${seed}, tab ${'AB'[j]}: ${log.join(', ')}`;
        const is = {
          at,
          kept: show(own.load().workouts),
          waits: show(own.drafts()),
          pain: show(own.recent().filter((w) => w.end === 'discomfort')),
          choice: own.keep,
        };
        const hurts = [...kept.values(), ...t.waits.values()].filter(
          (w) => w.end === 'discomfort'
        );
        expect(is).toEqual({
          at,
          kept: show(kept.values()),
          waits: show(t.waits.values()),
          pain: show([...hurts, ...t.pain.values()]),
          choice,
        });
      }
    }
    return log;
  }
  const ref = ({ id, date }: SavedWorkout) => ({ id, date });

  it('what is kept, what waits and what hurt are as the model says', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 400; seed++)
      for (const what of run(seed, 40)) seen.add(what);
    expect(seen.size).toBe(22);
  });

  /**
   * Workouts that overlap, pain told at any later time, tabs duplicated and
   * reloaded at any moment, nothing deleted. Whoever knows of a pain, from
   * the history or having reported it, gets no more than the start until a
   * workout begun after the report was done to the end.
   */
  it('nobody is told to do more after pain, whatever the order', () => {
    const FULL = { sets: 5, reps: 15, holdSec: null, restSec: 60 };
    const start = defaultPlan(SQUAT);
    let stood = 0;
    let over = 0;
    for (let seed = 1; seed <= 300; seed++) {
      let x = (seed * 7919) % 2147483647;
      const dice = (n: number) => {
        x = (x * 48271) % 2147483647;
        return Math.floor((x / 2147483647) * n);
      };
      const { pages, clock, reload, duplicatePage } = twoTabs();
      type Told = { at: number; id: string };
      const tabs = pages.map((page) => ({
        page,
        now: null as SavedWorkout | null,
        told: [] as Told[],
      }));
      const kept: Told[] = [];
      const log: string[] = [];
      for (let i = 0; i < 25; i++) {
        const k = dice(tabs.length);
        const t = tabs[k]!;
        const { own } = t.page;
        const what = ['do', 'do', 'hurt', 'reload', 'copy', 'keep'][dice(6)]!;
        log.push(`${k} ${what}`);
        clock.day++;
        if (what === 'do') {
          if (t.now) own.close(t.now.id);
          t.now = {
            ...workout(clock.day, [15, 15, 15, 15, 15], { end: 'done' }),
            plan: FULL,
          };
          for (const s of t.now.sets) s.effort = 'easy';
          // The tabs' workouts overlap: written down half a day later.
          clock.day += 0.5;
          own.record(t.now);
        } else if (what === 'hurt' && t.now && t.now.end === 'done') {
          t.now = { ...t.now, end: 'discomfort' };
          own.record(t.now);
          const told = { at: clock.day, id: t.now.id };
          t.told.push(told);
          if (own.wants(t.now.id)) kept.push(told);
        } else if (what === 'keep' && t.now) {
          own.choose(true);
          own.record(t.now, true);
          if (t.now.end === 'discomfort')
            kept.push(...t.told.filter((p) => p.id === t.now!.id));
        } else if (what === 'reload') {
          t.page = reload(t.page);
          t.now = null;
        } else if (what === 'copy' && tabs.length < 4) {
          tabs.push({
            page: duplicatePage(t.page),
            now: null,
            told: [...t.told],
          });
        }
        for (const [j, o] of tabs.entries()) {
          const list = o.page.own.recent();
          const now = dayMs(clock.day);
          const stands = [...o.told, ...kept].some(
            (p) =>
              !list.some(
                (w) => w.end === 'done' && Date.parse(w.date) > dayMs(p.at)
              )
          );
          if (!stands) {
            over++;
            continue;
          }
          stood++;
          const plan = startPlanFor(SQUAT, list, now);
          const kind = suggestionFor(list, SQUAT, now)?.advice.kind;
          const at = `seed ${seed}, tab ${j}: ${log.join(', ')}`;
          expect({ at, sets: plan.sets, more: kind === 'more' }).toEqual({
            at,
            sets: start.sets,
            more: false,
          });
        }
      }
    }
    expect(Math.min(stood, over)).toBeGreaterThan(1000);
  });
});
