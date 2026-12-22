import { describe, expect, it } from '@jest/globals';
import {
  adviceAfter,
  afterPain,
  DAMAGED_KEY,
  DRAFT_KEY,
  DraftStore,
  HISTORY_KEY,
  HistoryStore,
  KEEP_KEY,
  MAX_DRAFTS,
  MAX_WORKOUTS,
  OLD_HISTORY_KEY,
  LONG_AGO_MS,
  pastOf,
  startPlanFor,
  suggestionFor,
  toSaved,
  workoutId,
  type KeyValueStore,
  type SavedWorkout,
} from '../history';
import { defaultPlan, manualResult, summarizeWorkout } from '../workout';
import { def } from './helpers';

class Memory implements KeyValueStore {
  readonly data = new Map<string, string>();
  room = Infinity;
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (v.length > this.room)
      throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}
const store = () => {
  const m = new Memory();
  return { m, h: new HistoryStore(() => m) };
};
const PLAN = { sets: 1, reps: 10, holdSec: null, restSec: 60 };
const workout = (day: number, over: Partial<SavedWorkout> = {}) => {
  const at = Date.UTC(2026, 11, day, 11);
  const s = summarizeWorkout([manualResult('rep', 10, 1000)], 'rep', {
    efforts: ['ok'],
  });
  return {
    ...toSaved(
      workoutId(at, 'squat'),
      new Date(at).toISOString(),
      'squat',
      PLAN,
      s
    ),
    ...over,
  };
};

describe('history on the device (SQ-6)', () => {
  it('keeps workouts, newest first, and finds them again', () => {
    const { m, h } = store();
    expect(h.save(workout(1))).toBe('saved');
    expect(h.save(workout(3))).toBe('saved');
    expect(h.save(workout(2))).toBe('saved');
    const again = new HistoryStore(() => m).load();
    expect(again.workouts.map((w) => w.date.slice(8, 10))).toEqual([
      '03',
      '02',
      '01',
    ]);
    expect(again.damaged).toBe(false);
  });

  it('the same workout is updated, never doubled', () => {
    const { h } = store();
    h.save(workout(1));
    const w = workout(1);
    w.sets[0]!.effort = 'easy';
    expect(h.save(w)).toBe('updated');
    expect(h.load().workouts).toEqual([w]);
  });

  it('takes over the old history once, without inventing what it lacked', () => {
    const { m, h } = store();
    m.setItem(
      OLD_HISTORY_KEY,
      JSON.stringify([
        {
          date: '2026-12-10T10:00:00.000Z',
          exercise: 'squat',
          sets: [{ counted: 8, goodForm: 6 }],
        },
      ])
    );
    const { workouts } = h.load();
    expect(workouts).toHaveLength(1);
    expect(workouts[0]).toMatchObject({ exercise: 'squat', plan: null });
    expect(workouts[0]!.sets[0]).toMatchObject({
      counted: 8,
      goodForm: 6,
      assessed: null,
      effort: null,
    });
    expect(m.getItem(OLD_HISTORY_KEY)).toBeNull();
    expect(h.load().workouts).toEqual(workouts);
  });

  it('damaged data: what can be read stays, the rest is set aside', () => {
    const { m, h } = store();
    const good = workout(1);
    m.setItem(
      HISTORY_KEY,
      JSON.stringify({
        version: 2,
        workouts: [good, { exercise: 'squat' }, 7],
      })
    );
    expect(h.load()).toEqual({
      workouts: [good],
      damaged: true,
      newer: false,
    });
    expect(m.getItem(DAMAGED_KEY)).toBe('[{"exercise":"squat"},7]');
    m.setItem(HISTORY_KEY, '{"version":2,"workouts":[{"da');
    expect(h.load()).toEqual({ workouts: [], damaged: true, newer: false });
    expect(JSON.parse(m.getItem(DAMAGED_KEY)!)).toHaveLength(3);
    // And saving works again.
    expect(h.save(workout(2))).toBe('saved');
    expect(h.load().workouts).toHaveLength(1);
    expect(h.export()).toContain('damaged');
  });

  it('a full or missing store says so and loses nothing', () => {
    const { m, h } = store();
    h.save(workout(1));
    m.room = 10;
    expect(h.save(workout(2))).toBe('full');
    expect(h.load().workouts).toHaveLength(1);
    const none = new HistoryStore(() => null);
    expect(none.save(workout(1))).toBe('unavailable');
    expect(none.load()).toEqual({
      workouts: [],
      damaged: false,
      newer: false,
    });
    const blocked = new HistoryStore(() => {
      throw new Error('blocked');
    });
    expect(blocked.save(workout(1))).toBe('unavailable');
    expect(blocked.keep).toBeNull();
    expect(blocked.clear()).toBe(false);
  });

  it('no room to set damaged data aside: it stays where it is', () => {
    const { m, h } = store();
    // One row that cannot be read, between two that can.
    const rows = [workout(2), { exercise: 'squat', note: 'x' }, workout(1)];
    const raw = JSON.stringify({ version: 2, workouts: rows });
    m.setItem(HISTORY_KEY, raw);
    const set = m.setItem.bind(m);
    m.setItem = (k, v) => {
      if (k === DAMAGED_KEY)
        throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      set(k, v);
    };
    expect(h.load()).toMatchObject({ damaged: true });
    expect(m.getItem(HISTORY_KEY)).toBe(raw);
    // Saving and deleting work, and carry the unreadable row along.
    expect(h.save(workout(3))).toBe('saved');
    h.remove(workout(1).id);
    expect(h.load().workouts.map((w) => w.id)).toEqual([
      workout(3).id,
      workout(2).id,
    ]);
    expect(m.getItem(HISTORY_KEY)).toContain('"note":"x"');
    // Unreadable as a whole: nothing may take its place.
    const torn = '{"version":2,"workouts":[{"da';
    m.setItem(HISTORY_KEY, torn);
    expect(h.save(workout(4))).toBe('full');
    h.remove(workout(3).id);
    expect(m.getItem(HISTORY_KEY)).toBe(torn);
  });

  it('damaged parts are set aside once, not once for every visit', () => {
    const { m, h } = store();
    const file = JSON.stringify({ version: 2, workouts: [workout(1), 7] });
    for (let i = 0; i < 3; i++) {
      m.setItem(HISTORY_KEY, file);
      h.load();
    }
    expect(JSON.parse(m.getItem(DAMAGED_KEY)!)).toEqual([7]);
    h.remove(workout(1).id);
    expect(h.load()).toMatchObject({ workouts: [], damaged: true });
  });

  it('a history from a newer version is read, never rewritten', () => {
    const { m, h } = store();
    const raw = JSON.stringify({
      version: 3,
      workouts: [{ ...workout(1), mood: 'good' }],
      added: true,
    });
    m.setItem(HISTORY_KEY, raw);
    expect(h.load()).toMatchObject({ newer: true, damaged: false });
    expect(h.load().workouts).toHaveLength(1);
    expect(h.save(workout(2))).toBe('newer');
    h.remove(workout(1).id);
    expect(m.getItem(HISTORY_KEY)).toBe(raw);
    // Still the person's own data: it can be taken out and deleted.
    expect(h.export()).toContain('mood');
    expect(h.clear()).toBe(true);
    expect(h.load()).toMatchObject({ workouts: [], newer: false });
  });

  it('a value this version does not know is not guessed', () => {
    const { m, h } = store();
    m.setItem(
      HISTORY_KEY,
      JSON.stringify({
        version: 2,
        workouts: [{ ...workout(1), end: 'injured' }, workout(2)],
      })
    );
    expect(h.load().workouts.map((w) => w.id)).toEqual([workout(2).id]);
    expect(m.getItem(DAMAGED_KEY)).toContain('injured');
  });

  it('scenario 18: deleting removes every key, and it stays usable', () => {
    const { m, h } = store();
    h.keep = true;
    h.save(workout(1));
    m.setItem(OLD_HISTORY_KEY, '[]');
    m.setItem(DAMAGED_KEY, '[]');
    new DraftStore(() => m).write(workout(1));
    m.setItem('gfe.muscleView.v1', 'off'); // a setting, not training data
    expect(h.clear()).toBe(true);
    expect([...m.data.keys()]).toEqual(['gfe.muscleView.v1']);
    expect(h.keep).toBeNull();
    expect(h.load().workouts).toEqual([]);
    expect(h.save(workout(2))).toBe('saved');
  });

  it('the choice to keep is remembered, both ways', () => {
    const { m, h } = store();
    expect(h.keep).toBeNull();
    h.keep = false;
    expect(h.keep).toBe(false);
    expect(m.getItem(KEEP_KEY)).toBe('no');
  });

  it('a choice that could not be written down says why', () => {
    const { m, h } = store();
    expect(h.choose(true)).toBe('saved');
    m.room = 0;
    // "No" still counts when there is no room to write it.
    expect(h.choose(false)).toBe('full');
    expect(h.keep).toBeNull();
    expect(h.choose(true)).toBe('full');
    expect(new HistoryStore(() => null).choose(true)).toBe('unavailable');
    const blocked = new HistoryStore(() => {
      throw new Error('SecurityError');
    });
    expect(blocked.choose(true)).toBe('unavailable');
  });

  it('never grows without end', () => {
    const { h } = store();
    for (let i = 0; i < MAX_WORKOUTS + 5; i++) h.save(workout(1 + i));
    const { workouts } = h.load();
    expect(workouts).toHaveLength(MAX_WORKOUTS);
    expect(workouts[0]!.id).toBe(workout(MAX_WORKOUTS + 5).id);
  });

  it('holds no body data and no joints', () => {
    const keys = JSON.stringify(workout(1));
    expect(keys).not.toMatch(/weight|height|landmark|frame|age/i);
  });

  it('earlier workouts feed the advice, without today’s', () => {
    const list = [workout(3), workout(2, { exercise: 'plank' }), workout(1)];
    const past = pastOf(list, 'squat', workout(3).id);
    expect(past).toEqual([
      { plan: PLAN, end: 'done', reached: true, efforts: ['ok'] },
    ]);
  });
});

describe('the suggestion on coming back (SQ-5)', () => {
  const easy = (day: number) => {
    const w = workout(day);
    w.sets[0]!.effort = 'easy';
    return w;
  };
  it('follows the last workout of that exercise', () => {
    const now = Date.parse(workout(3).date) + 1;
    expect(suggestionFor([], def('squat'), now)).toBeNull();
    expect(suggestionFor([easy(3)], def('plank'), now)).toBeNull();
    const s = suggestionFor([easy(3), workout(1)], def('squat'), now)!;
    expect(s.from.id).toBe(workout(3).id);
    expect(s.advice).toMatchObject({ kind: 'more', plan: { reps: 12 } });
  });
  it('after a long break: the same again, never more', () => {
    const now = Date.parse(workout(3).date) + LONG_AGO_MS + 1;
    expect(suggestionFor([easy(3)], def('squat'), now)!.advice).toEqual({
      kind: 'same',
      plan: PLAN,
      reasons: ['longAgo'],
    });
  });
  it('pain is remembered, also before the first repetition', () => {
    const now = Date.parse(workout(3).date) + 1;
    const hurt = workout(3, { end: 'discomfort', sets: [] });
    // The next suggestion for it: no target.
    expect(suggestionFor([hurt, easy(2)], def('squat'), now)!.advice).toEqual({
      kind: 'rest',
      plan: null,
      reasons: ['discomfort'],
    });
    // Another exercise since then: nothing is added there, either.
    const plank = { ...hurt, id: 'p', exercise: 'plank' };
    expect(suggestionFor([plank, easy(2)], def('squat'), now)!.advice).toEqual({
      kind: 'same',
      plan: PLAN,
      reasons: ['painBefore'],
    });
    // Right after the first good workout that follows it: still the same.
    const today = summarizeWorkout([manualResult('rep', 10, 1000)], 'rep', {
      efforts: ['easy'],
    });
    expect(
      adviceAfter(PLAN, today, [plank, easy(2)], 'squat', 'today')
    ).toMatchObject({ kind: 'same', reasons: ['painBefore'] });
    expect(adviceAfter(PLAN, today, [easy(2)], 'squat', 'today').kind).toBe(
      'more'
    );
  });

  it('the plan to start from never grows after pain', () => {
    const now = Date.parse(workout(3).date) + 1;
    const SQUAT = def('squat');
    const own = defaultPlan(SQUAT);
    expect(startPlanFor(SQUAT, [], now)).toEqual(own);
    const big = { sets: 5, reps: 20, holdSec: null, restSec: 15 };
    const last = (end: SavedWorkout['end']) =>
      startPlanFor(SQUAT, [workout(3, { plan: big, end })], now);
    expect(last('done')).toEqual(big);
    expect(last('discomfort')).toEqual({
      ...own,
      restSec: Math.max(own.restSec, 15),
    });
    const small = { sets: 1, reps: 5, holdSec: null, restSec: 120 };
    expect(
      startPlanFor(SQUAT, [workout(3, { plan: small, end: 'discomfort' })], now)
    ).toEqual(small);
  });

  it('pain in one exercise goes for the plan of every other', () => {
    const now = Date.parse(workout(3).date) + 1;
    const SQUAT = def('squat');
    const own = defaultPlan(SQUAT);
    const big = { sets: 5, reps: 20, holdSec: null, restSec: 15 };
    const before = workout(1, { plan: big });
    const hurt = workout(2, { id: 'p', exercise: 'plank', end: 'discomfort' });
    const start = { ...own, restSec: Math.max(own.restSec, 15) };
    expect(startPlanFor(SQUAT, [hurt, before], now)).toEqual(start);
    expect(suggestionFor([hurt, before], SQUAT, now)!.advice).toEqual({
      kind: 'less',
      plan: start,
      reasons: ['painRestart'],
    });
    // A squat done since then speaks for itself.
    const since = workout(3, { plan: big });
    expect(startPlanFor(SQUAT, [since, hurt, before], now)).toEqual(big);
  });

  it('pain stands until the exercise is done to the end once', () => {
    const now = Date.parse(workout(5).date) + 1;
    const SQUAT = def('squat');
    const own = defaultPlan(SQUAT);
    const big = { sets: 5, reps: 20, holdSec: null, restSec: 15 };
    const start = { ...own, restSec: Math.max(own.restSec, 15) };
    const hurt = workout(1, { plan: big, end: 'discomfort' });
    // One repetition and gone is no proof that it is well again.
    const early = workout(2, { plan: big, end: 'early' });
    expect(startPlanFor(SQUAT, [early, hurt], now)).toEqual(start);
    expect(suggestionFor([early, hurt], SQUAT, now)!.advice).toEqual({
      kind: 'less',
      plan: start,
      reasons: ['painRestart'],
    });
    expect(afterPain(SQUAT, big, [early, hurt], now)).toEqual(start);
    // Another pain, in another exercise, brings no target back.
    const plank = workout(3, { id: 'p', exercise: 'plank', end: 'discomfort' });
    expect(suggestionFor([plank, hurt], SQUAT, now)!.advice.kind).toBe('rest');
    // Done to the end: its plan counts again, and nothing is added yet.
    const well = { ...easy(4), plan: big };
    expect(startPlanFor(SQUAT, [well, early, hurt], now)).toEqual(big);
    expect(afterPain(SQUAT, big, [well, early, hurt], now)).toEqual(big);
    const small = suggestionFor([easy(4), early, hurt], SQUAT, now)!.advice;
    expect(small).toMatchObject({ kind: 'same', reasons: ['painBefore'] });
  });

  it('a plan out of range or a date still to come misleads nobody', () => {
    const now = Date.parse(workout(3).date) + 1;
    const wild = easy(3);
    wild.plan = { sets: 40, reps: 900, holdSec: null, restSec: 1 };
    expect(suggestionFor([wild], def('squat'), now)!.advice.plan).toEqual({
      sets: 5,
      reps: 20,
      holdSec: null,
      restSec: 15,
    });
    // The clock was a year ahead once: that workout does not hide the pain
    // reported since.
    const ahead = easy(365);
    const hurt = workout(3, { end: 'discomfort' });
    expect(suggestionFor([ahead, hurt], def('squat'), now)!.advice.kind).toBe(
      'rest'
    );
  });

  it('records from before R21 (no plan) suggest nothing', () => {
    expect(
      suggestionFor([workout(1, { plan: null })], def('squat'), 0)
    ).toBeNull();
  });
});

describe('workouts cut off (SQ-6, scenario 14)', () => {
  it('come back after a reload; empty or broken ones do not', () => {
    const m = new Memory();
    const d = new DraftStore(() => m);
    expect(d.read()).toEqual([]);
    d.write(workout(1, { end: 'early' }));
    expect(new DraftStore(() => m).read()).toMatchObject([{ end: 'early' }]);
    d.write(workout(1, { sets: [] }));
    expect(d.read()).toEqual([]);
    // Pain before the first repetition is not nothing.
    d.write(workout(1, { sets: [], end: 'discomfort' }));
    expect(d.read()).toMatchObject([{ end: 'discomfort' }]);
    m.setItem(DRAFT_KEY, '{');
    expect(d.read()).toEqual([]);
    d.clear();
    expect(m.getItem(DRAFT_KEY)).toBeNull();
    m.room = 1;
    expect(d.write(workout(1))).toBe(false);
  });

  it('the next workout does not push the one before out', () => {
    const m = new Memory();
    const d = new DraftStore(() => m);
    d.write(workout(1, { end: 'early' }));
    d.write(workout(2, { end: 'early' }));
    // Written again after another set: still one record each.
    d.write(workout(2, { end: 'discomfort' }));
    expect(d.read().map((w) => [w.id, w.end])).toEqual([
      [workout(2).id, 'discomfort'],
      [workout(1).id, 'early'],
    ]);
    d.drop(workout(2).id);
    expect(d.read().map((w) => w.id)).toEqual([workout(1).id]);
    d.drop(workout(1).id);
    expect(m.getItem(DRAFT_KEY)).toBeNull();
    for (let i = 1; i <= MAX_DRAFTS + 3; i++) d.write(workout(i));
    expect(d.read()).toHaveLength(MAX_DRAFTS);
    expect(d.read()[0]!.id).toBe(workout(MAX_DRAFTS + 3).id);
  });
});
