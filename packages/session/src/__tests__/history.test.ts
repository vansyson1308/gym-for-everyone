import { describe, expect, it } from '@jest/globals';
import {
  adviceAfter,
  afterPain,
  didMore,
  DRAFT_KEY,
  HistoryStore,
  isFurther,
  KEEP_KEY,
  MAX_WORKOUTS,
  OLD_HISTORY_KEY,
  LONG_AGO_MS,
  painStands,
  pastOf,
  startPlanFor,
  suggestionFor,
  TabStore,
  tidy,
  toSaved,
  WORKOUT_PREFIX,
  workoutId,
  type KeyValueStore,
  type SavedWorkout,
} from '../history';
import {
  defaultPlan,
  manualResult,
  summarizeWorkout,
  type WorkoutPlan,
} from '../workout';
import { def } from './helpers';

class Memory implements KeyValueStore {
  readonly data = new Map<string, string>();
  /** For one value, and for everything together. */
  room = Infinity;
  total = Infinity;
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
    const others = [...this.data].filter(([x]) => x !== k).flat();
    if (v.length > this.room || [...others, k, v].join('').length > this.total)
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
/** The same with every set of its plan done in full: "xong một buổi". */
const full = (w: SavedWorkout): SavedWorkout => ({
  ...w,
  sets: Array.from({ length: w.plan!.sets }, () => ({
    ...w.sets[0]!,
    counted: w.plan!.reps!,
  })),
});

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
    expect(h.save(w)).toBe('saved');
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

  it('an old list there is no room to move is read where it is', () => {
    const { m, h } = store();
    const row = (day: number) => ({
      date: `2026-12-${day}T10:00:00.000Z`,
      exercise: 'squat',
      sets: [{ counted: day, goodForm: 6 }],
    });
    m.setItem(OLD_HISTORY_KEY, JSON.stringify([row(10), row(11), 7]));
    m.room = 0;
    expect(h.load().workouts.map((w) => w.sets[0]!.counted)).toEqual([11, 10]);
    m.room = m.getItem(OLD_HISTORY_KEY)!.length - 1;
    // Deleting needs no room: the row goes for good.
    expect(h.remove(h.load().workouts[0]!.id)).toBe(true);
    m.room = Infinity;
    expect(h.load()).toMatchObject({
      workouts: [{ sets: [{ counted: 10 }] }],
      damaged: true,
    });
    expect(m.getItem(OLD_HISTORY_KEY)).toBe('[7]');
  });

  it('an old list on a nearly full device leaves the room it finds', () => {
    const { m, h } = store();
    const rows = Array.from({ length: 20 }, (_, i) => ({
      date: `2026-11-${i + 10}T10:00:00.000Z`,
      exercise: 'squat',
      sets: [{ counted: 8, goodForm: 6 }],
    }));
    m.setItem(OLD_HISTORY_KEY, JSON.stringify(rows));
    m.total = [...m.data].flat().join('').length + 1000;
    expect(h.load().workouts).toHaveLength(20);
    expect([...m.data.keys()]).toEqual([OLD_HISTORY_KEY]);
    expect(h.save(workout(1))).toBe('saved');
    expect(h.load().workouts).toHaveLength(21);
  });

  it('damaged data: what can be read stays, the rest is not touched', () => {
    const { m, h } = store();
    const torn = '{"version":2,"da';
    h.save(workout(1));
    m.setItem(WORKOUT_PREFIX + 'x', torn);
    m.setItem(OLD_HISTORY_KEY, '[{"exercise":"squ');
    for (let i = 0; i < 2; i++)
      expect(h.load()).toEqual({
        workouts: [workout(1)],
        damaged: true,
        unavailable: false,
      });
    // Saving and deleting go on as ever.
    expect(h.save(workout(2))).toBe('saved');
    expect(h.remove(workout(1).id)).toBe(true);
    expect(h.load().workouts).toEqual([workout(2)]);
    expect(m.getItem(WORKOUT_PREFIX + 'x')).toBe(torn);
    expect(JSON.parse(h.export()).damaged).toEqual([torn, '[{"exercise":"squ']);
    expect(h.clear()).toBe(true);
    expect(h.load()).toMatchObject({ workouts: [], damaged: false });
  });

  it('a full or missing store says so and loses nothing', () => {
    const { m, h } = store();
    h.save(workout(1));
    m.room = 10;
    expect(h.save(workout(2))).toBe('full');
    expect(h.load().workouts).toHaveLength(1);
    const none = new HistoryStore(() => null);
    expect(none.save(workout(1))).toBe('unavailable');
    // Not to be taken for a history with nothing in it.
    expect(none.load()).toMatchObject({ workouts: [], unavailable: true });
    expect(h.load().unavailable).toBe(false);
    expect(none.has('x')).toBeNull();
    const blocked = new HistoryStore(() => {
      throw new Error('blocked');
    });
    expect(blocked.save(workout(1))).toBe('unavailable');
    expect(blocked.keep).toBeNull();
    expect(blocked.clear()).toBe(false);
    expect(blocked.remove(workout(1).id)).toBe(false);
    // Nobody can tell: that is not "it was deleted".
    expect(blocked.has(workout(1).id)).toBeNull();
    expect(h.has(workout(1).id)).toBe(true);
    expect(h.has(workout(2).id)).toBe(false);
  });

  it('two tabs that write at the same moment lose nothing', () => {
    // Each tab read the store before the other wrote.
    const { m, h } = store();
    const other = new HistoryStore(() => m);
    h.save(workout(1));
    const set = m.setItem.bind(m);
    m.setItem = (k, v) => {
      m.setItem = set;
      other.save(workout(3));
      other.remove(workout(1).id);
      set(k, v);
    };
    h.save(workout(2));
    expect(h.load().workouts).toEqual([workout(3), workout(2)]);
  });

  it('an older copy never replaces the record', () => {
    const { h } = store();
    const set = workout(1).sets[0]!;
    const early = workout(1, { end: 'early' });
    const done = workout(1, { sets: [set, set] });
    expect(h.save(done)).toBe('saved');
    expect(h.save(early)).toBe('saved');
    expect(h.load().workouts).toEqual([done]);
    expect(isFurther(done, early)).toBe(true);
    expect(isFurther(early, done)).toBe(false);
    expect(isFurther(done, done)).toBe(false);
    // Ended, or answered: further. A later answer still replaces it.
    expect(isFurther(workout(1), early)).toBe(true);
    const silent = workout(1, { sets: [{ ...set, effort: null }] });
    expect(isFurther(workout(1), silent)).toBe(true);
    // Half a set, written when the page was hidden, and the whole one.
    const half = workout(1, { end: 'early', sets: [{ ...set, counted: 3 }] });
    expect(isFurther(early, half)).toBe(true);
    expect(isFurther(half, early)).toBe(false);
    expect(didMore(early, half)).toBe(true);
    // An answer is not more done.
    expect(didMore(workout(1), silent)).toBe(false);
    expect(tidy([half, early])).toEqual([early]);
    const hard = workout(1, { sets: [set, { ...set, effort: 'hard' }] });
    h.save(hard);
    expect(h.load().workouts).toEqual([hard]);
    // Pain said after the end is the last word.
    h.save({ ...hard, end: 'discomfort' });
    expect(h.load().workouts[0]!.end).toBe('discomfort');
    // No copy that does not know of it takes it back, however much it has.
    h.save(hard);
    h.save({ ...hard, sets: [set, set, set] });
    expect(h.load().workouts[0]!.end).toBe('discomfort');
  });

  it('a record from a newer version is shown and kept as it is', () => {
    const { m, h } = store();
    const key = WORKOUT_PREFIX + workout(1).id;
    const raw = JSON.stringify({ version: 3, ...workout(1), mood: 'good' });
    m.setItem(key, raw);
    expect(h.load()).toMatchObject({
      workouts: [workout(1)],
      damaged: false,
    });
    expect(h.save(workout(2))).toBe('saved');
    expect(m.getItem(key)).toBe(raw);
    // Still the person's own data: it can be taken out and deleted.
    expect(h.export()).toContain('mood');
    expect(h.clear()).toBe(true);
    expect(h.load().workouts).toEqual([]);
  });

  it('a value this version does not know is not guessed', () => {
    const { m, h } = store();
    h.save(workout(2));
    m.setItem(
      WORKOUT_PREFIX + workout(1).id,
      JSON.stringify({ ...workout(1), end: 'injured' })
    );
    expect(h.load()).toMatchObject({
      workouts: [workout(2)],
      damaged: true,
    });
    expect(h.export()).toContain('injured');
  });

  it('scenario 18: deleting removes every key, and it stays usable', () => {
    const { m, h } = store();
    h.keep = true;
    h.save(workout(1));
    m.setItem(OLD_HISTORY_KEY, '[]');
    m.setItem(WORKOUT_PREFIX + 'torn', '{');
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
    for (let i = 0; i < MAX_WORKOUTS + 5; i++) h.save(workout(10 + i));
    const { workouts } = h.load();
    expect(workouts).toHaveLength(MAX_WORKOUTS);
    expect(workouts[0]!.id).toBe(workout(MAX_WORKOUTS + 14).id);
    // The clock was wrong once: what was just saved is not the one to go.
    expect(h.save(workout(1))).toBe('saved');
    expect(h.has(workout(1).id)).toBe(true);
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
      adviceAfter(PLAN, today, [plank, easy(2)], def('squat'), 'today', now)
    ).toMatchObject({ kind: 'same', reasons: ['painBefore'] });
    expect(
      adviceAfter(PLAN, today, [easy(2)], def('squat'), 'today', now).kind
    ).toBe('more');
  });

  it('the summary says what the choose screen will say', () => {
    // Pain in plank, then a squat raised by hand and stopped early.
    const SQUAT = def('squat');
    const now = Date.parse(workout(3).date) + 1;
    const plan = { sets: 5, reps: 18, holdSec: null, restSec: 60 };
    const hurt = workout(1, { exercise: 'plank', end: 'discomfort' });
    const s = summarizeWorkout([manualResult('rep', 4, 1000)], 'rep', {
      end: 'early',
    });
    const w = toSaved(workout(3).id, workout(3).date, 'squat', plan, s);
    const after = adviceAfter(plan, s, [hurt], SQUAT, w.id, now);
    expect(after).toMatchObject({ kind: 'less', reasons: ['painRestart'] });
    expect(suggestionFor([w, hurt], SQUAT, now)!.advice).toEqual(after);
  });

  it('they agree about pain told in another tab meanwhile', () => {
    const SQUAT = def('squat');
    const plan = { sets: 2, reps: 16, holdSec: null, restSec: 60 };
    const one = manualResult('rep', 16, 1000);
    const s = summarizeWorkout([one, one], 'rep', {
      efforts: ['easy', 'easy'],
    });
    const w = toSaved(workout(3).id, workout(3).date, 'squat', plan, s);
    const now = Date.parse(w.date) + 600_000;
    const told = (ms: number) =>
      workout(2, {
        exercise: 'pushup',
        end: 'discomfort',
        hurtAt: new Date(Date.parse(w.date) + ms).toISOString(),
      });
    const during = adviceAfter(plan, s, [told(60_000)], SQUAT, w.id, now);
    expect(during).toMatchObject({ kind: 'less', reasons: ['painRestart'] });
    expect(suggestionFor([w, told(60_000)], SQUAT, now)!.advice).toEqual(
      during
    );
    // Told before it began, one workout done to the end is an answer.
    const before = adviceAfter(plan, s, [told(-60_000)], SQUAT, w.id, now);
    expect(before).toMatchObject({ kind: 'same', reasons: ['painBefore'] });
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
    const since = full(workout(3, { plan: big }));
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
    // Nor is one repetition and "Xong hiệp" in every set (R23).
    const token = full(workout(3, { plan: big }));
    token.sets[4]!.counted = 1;
    expect(startPlanFor(SQUAT, [token, hurt], now)).toEqual(start);
    expect(suggestionFor([token, hurt], SQUAT, now)!.advice).toEqual({
      kind: 'less',
      plan: start,
      reasons: ['painRestart'],
    });
    const after = full(workout(4, { plan: { ...own } }));
    after.sets.forEach((x) => (x.effort = 'easy'));
    expect(
      suggestionFor([after, token, hurt], SQUAT, now)!.advice
    ).toMatchObject({ kind: 'same', reasons: ['painBefore'] });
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
    const well = full({ ...easy(4), plan: big });
    expect(startPlanFor(SQUAT, [well, early, hurt], now)).toEqual(big);
    expect(afterPain(SQUAT, big, [well, early, hurt], now)).toEqual(big);
    const small = suggestionFor([easy(4), early, hurt], SQUAT, now)!.advice;
    expect(small).toMatchObject({ kind: 'same', reasons: ['painBefore'] });
  });

  it('three repetitions are no proof; the way back goes by small steps', () => {
    const SQUAT = def('squat');
    const big = { sets: 3, reps: 15, holdSec: null, restSec: 60 };
    const hurt = workout(1, { plan: big, end: 'discomfort' });
    let list = [hurt];
    let plan: WorkoutPlan = { ...big, sets: 1, reps: 3 };
    const seen: string[] = [];
    for (let day = 2; day < 12; day++) {
      const now = Date.parse(workout(day).date) + 1;
      const w = full(workout(day, { plan }));
      for (const x of w.sets) x.effort = 'easy';
      const s = summarizeWorkout(
        w.sets.map((x) => manualResult('rep', x.counted, 1000)),
        'rep',
        { efforts: w.sets.map((x) => x.effort) }
      );
      // Right after it, and on coming back: the same words.
      const a = adviceAfter(plan, s, list, SQUAT, w.id, now);
      list = [w, ...list];
      expect(suggestionFor(list, SQUAT, now)!.advice).toEqual(a);
      const held = painStands(list, SQUAT, now);
      expect(afterPain(SQUAT, big, list, now)).toEqual(
        held ? defaultPlan(SQUAT) : big
      );
      seen.push(`${plan.sets}×${plan.reps} ${a.kind}${held ? '' : ' free'}`);
      plan = a.plan!;
    }
    expect(seen).toEqual([
      '1×3 same',
      '1×3 more',
      '1×5 more',
      '1×7 more',
      '1×9 more',
      '1×10 more',
      '2×10 same free',
      '2×10 more free',
      '2×12 more free',
      '2×14 more free',
    ]);
  });

  it('the clock set back a week, one workout done: the pain still stands', () => {
    const SQUAT = def('squat');
    const big = { sets: 3, reps: 15, holdSec: null, restSec: 60 };
    const own = defaultPlan(SQUAT);
    const hurt = workout(10, { plan: big, end: 'discomfort', order: 1 });
    const w = (day: number, order: number) =>
      full(workout(day, { plan: { ...own }, order }));
    const now = Date.parse(workout(4).date);
    const cap = (list: SavedWorkout[]) =>
      afterPain(SQUAT, big, tidy(list), now);
    expect(cap([hurt, w(3, 2)])).toEqual(own);
    expect(cap([hurt, w(3, 2), w(4, 3)])).toEqual(big);
    // With the clock right one is enough.
    const right = Date.parse(workout(12).date);
    expect(afterPain(SQUAT, big, tidy([hurt, w(11, 2)]), right)).toEqual(big);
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
  });

  describe('a clock that was wrong hides no pain and invents none', () => {
    const SQUAT = def('squat');
    const own = defaultPlan(SQUAT);
    const big = { sets: 5, reps: 18, holdSec: null, restSec: 60 };
    const now = Date.parse(workout(10).date) + 1;
    /** `order`: what came after what; `day`: what the clock said. */
    const done = (order: number, day: number) =>
      full({ ...easy(day), plan: big, order });
    const hurt = (order: number, day: number, exercise = 'squat') =>
      workout(day, {
        id: `hurt ${order}`,
        exercise,
        plan: big,
        end: 'discomfort',
        order,
      });
    const said = (list: SavedWorkout[]) => ({
      kind: suggestionFor(tidy(list), SQUAT, now)!.advice.kind,
      sets: startPlanFor(SQUAT, tidy(list), now).sets,
    });

    it.each([
      ['three days ahead, put right since', 13],
      ['a year ahead', 375],
      ['two days behind', 8],
    ])('pain reported with the clock %s', (_, day) => {
      const before = done(1, 9);
      expect(said([before, hurt(2, day)])).toEqual({
        kind: 'rest',
        sets: own.sets,
      });
      expect(said([before, hurt(2, day, 'plank')])).toEqual({
        kind: 'less',
        sets: own.sets,
      });
      // Done to the end since then. With the clock changed only the count
      // says so: that is over after the second time (R24).
      const since = done(3, 10);
      const once = [before, hurt(2, day), since];
      expect(said(once)).toEqual(
        day > 10 ? { kind: 'less', sets: own.sets } : { kind: 'same', sets: 5 }
      );
      expect(said([...once, { ...done(4, 10), id: 'again' }])).toEqual({
        kind: day > 10 ? 'same' : 'more',
        sets: 5,
      });
      const s = summarizeWorkout(
        Array.from({ length: big.sets }, () => manualResult('rep', 18, 1000)),
        'rep',
        { efforts: ['ok', 'ok', 'ok', 'ok', 'easy'] }
      );
      const after = (others: SavedWorkout[]) =>
        adviceAfter(big, s, others, SQUAT, workout(10).id, now).kind;
      expect(after([before, hurt(2, day)])).toBe(day > 10 ? 'less' : 'same');
      expect(after([before, hurt(2, day), { ...since, id: 'one' }])).toBe(
        day > 10 ? 'same' : 'more'
      );
    });

    it('a workout with the clock a year ahead does not hide pain since', () => {
      expect(said([done(1, 375), hurt(2, 10)]).kind).toBe('rest');
    });

    it('told on the summary, after another one was done: that is no answer', () => {
      const at = (day: number) => workout(day).date;
      const told = { ...hurt(1, 7), hurtAt: at(9) };
      const before = said([told, done(2, 8)]);
      expect(before).toEqual({ kind: 'rest', sets: own.sets });
      expect(said([told, done(2, 8), done(3, 10)]).kind).toBe('same');
      // Told with the clock a year behind: not before that workout began.
      const behind = { ...hurt(1, 9), hurtAt: at(-350) };
      expect(said([behind, done(2, 8)]).kind).toBe('rest');
      // Done with the clock a year ahead: nobody knows when that was.
      expect(said([told, done(2, 375)]).sets).toBe(own.sets);
      // A clock three days ahead when it was told: the count has to do, and
      // the workout done meanwhile is not enough by itself.
      const ahead = { ...told, hurtAt: at(13) };
      expect(said([ahead, done(2, 8)])).toEqual({
        kind: 'less',
        sets: own.sets,
      });
      const back = [ahead, done(3, 10)];
      expect(said(back).kind).toBe('less');
      expect(said([...back, { ...done(4, 10), id: 'again' }]).kind).toBe(
        'same'
      );
    });

    it('two tabs count apart: the higher number alone proves nothing', () => {
      // Two workouts nobody kept, in a tab that did not hear of the pain.
      expect(said([done(2, 8), hurt(1, 9)])).toEqual({
        kind: 'rest',
        sets: own.sets,
      });
    });
  });

  it('records from before R21 (no plan) suggest nothing', () => {
    expect(
      suggestionFor([workout(1, { plan: null })], def('squat'), 0)
    ).toBeNull();
  });
});

describe('workouts cut off (SQ-6, scenario 14)', () => {
  const entry = (w: SavedWorkout, waits = true, older = false) => ({
    w,
    waits,
    older,
  });
  it('come back after a reload; empty or broken ones do not', () => {
    const m = new Memory();
    const again = () => new TabStore(() => m).read();
    const t = new TabStore(() => m);
    expect(t.read()).toEqual([]);
    const cut = entry(workout(1, { end: 'early' }), false, true);
    expect(t.put(cut)).toBe(true);
    expect(again()).toEqual([cut]);
    t.put(entry(workout(1, { sets: [] })));
    expect(again()).toEqual([]);
    // Pain before the first repetition is not nothing.
    t.put(entry(workout(1, { sets: [], end: 'discomfort' })));
    expect(again()).toMatchObject([{ w: { end: 'discomfort' }, waits: true }]);
    for (const text of ['{', '7', '[7,null]', '{"w":1}']) {
      m.setItem(DRAFT_KEY, text);
      expect(again()).toEqual([]);
    }
    t.drop(workout(1).id);
    expect(m.getItem(DRAFT_KEY)).toBeNull();
  });

  it('are known as long as the page is open, also without room', () => {
    const m = new Memory();
    m.room = 1;
    for (const get of [() => m, () => null]) {
      const t = new TabStore(get);
      expect(t.put(entry(workout(1)))).toBe(false);
      expect(t.read()).toEqual([entry(workout(1))]);
    }
  });

  it('the next workout does not push the one before out', () => {
    const m = new Memory();
    const t = new TabStore(() => m);
    t.put(entry(workout(2, { end: 'early' })));
    t.put(entry(workout(1, { end: 'early' })));
    // Written again after another set: still one record each.
    t.put(entry(workout(2, { end: 'discomfort' })));
    expect(t.read().map((e) => [e.w.id, e.w.end])).toEqual([
      [workout(2).id, 'discomfort'],
      [workout(1).id, 'early'],
    ]);
    t.drop(workout(2).id);
    expect(t.read().map((e) => e.w.id)).toEqual([workout(1).id]);
  });
});
