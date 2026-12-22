import { describe, expect, it } from '@jest/globals';
import {
  DAMAGED_KEY,
  DRAFT_KEY,
  DraftStore,
  HISTORY_KEY,
  HistoryStore,
  KEEP_KEY,
  MAX_WORKOUTS,
  OLD_HISTORY_KEY,
  LONG_AGO_MS,
  pastOf,
  suggestionFor,
  toSaved,
  workoutId,
  type KeyValueStore,
  type SavedWorkout,
} from '../history';
import { manualResult, summarizeWorkout } from '../workout';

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
    expect(h.load()).toEqual({ workouts: [good], damaged: true });
    expect(m.getItem(DAMAGED_KEY)).toContain('\\"exercise\\":\\"squat\\"');
    m.setItem(HISTORY_KEY, '{"version":2,"workouts":[{"da');
    expect(h.load()).toEqual({ workouts: [], damaged: true });
    expect(JSON.parse(m.getItem(DAMAGED_KEY)!)).toHaveLength(2);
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
    expect(none.load()).toEqual({ workouts: [], damaged: false });
    const blocked = new HistoryStore(() => {
      throw new Error('blocked');
    });
    expect(blocked.save(workout(1))).toBe('unavailable');
    expect(blocked.keep).toBeNull();
    expect(blocked.clear()).toBe(false);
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
    expect(suggestionFor([], 'squat', now)).toBeNull();
    expect(suggestionFor([easy(3)], 'plank', now)).toBeNull();
    const s = suggestionFor([easy(3), workout(1)], 'squat', now)!;
    expect(s.from.id).toBe(workout(3).id);
    expect(s.advice).toMatchObject({ kind: 'more', plan: { reps: 12 } });
  });
  it('after a long break: the same again, never more', () => {
    const now = Date.parse(workout(3).date) + LONG_AGO_MS + 1;
    expect(suggestionFor([easy(3)], 'squat', now)!.advice).toEqual({
      kind: 'same',
      plan: PLAN,
      reasons: ['longAgo'],
    });
  });
  it('records from before R21 (no plan) suggest nothing', () => {
    expect(suggestionFor([workout(1, { plan: null })], 'squat', 0)).toBeNull();
  });
});

describe('a workout in progress (SQ-6, scenario 14)', () => {
  it('comes back after a reload; empty or broken drafts do not', () => {
    const m = new Memory();
    const d = new DraftStore(() => m);
    expect(d.read()).toBeNull();
    d.write(workout(1, { end: 'early' }));
    expect(new DraftStore(() => m).read()).toMatchObject({ end: 'early' });
    d.write(workout(1, { sets: [] }));
    expect(d.read()).toBeNull();
    m.setItem(DRAFT_KEY, '{');
    expect(d.read()).toBeNull();
    d.clear();
    expect(m.getItem(DRAFT_KEY)).toBeNull();
    m.room = 1;
    expect(() => d.write(workout(1))).not.toThrow();
  });
});
