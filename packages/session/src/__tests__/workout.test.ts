import { describe, expect, it } from '@jest/globals';
import { scoreRep, type RepRecord, type Severity } from '@gfe/core';
import { SetSession } from '../session';
import {
  COUNTDOWN_STEP_MS,
  defaultPlan,
  manualResult,
  normalizePlan,
  setResult,
  summarizeWorkout,
  Workout,
  type FlowCue,
  type SetResult,
  type TickOptions,
  type WorkoutPlan,
} from '../workout';
import { CONTENT, CUES, def, snap } from './helpers';

const SQUAT = def('squat');
const PUSHUP = def('pushup');
const PLANK = def('plank');

function rep(
  i: number,
  faults: Array<{ ruleId: string; severity: Severity }>,
  romPct: number
): RepRecord {
  return {
    index: i,
    startT: i * 1000,
    endT: i * 1000 + 900,
    countT: i * 1000 + 900,
    durationMs: 900,
    outcome: 'valid',
    formScore: scoreRep(faults, romPct),
    romPct,
    romAngle: 80,
    tempo: { downMs: 400, bottomMs: 100, upMs: 400 },
    romLeftPct: null,
    romRightPct: null,
    faults,
    slow: false,
  };
}

/** A push-up set from hand-made REP_DONE events. */
function pushupSet(reps: RepRecord[]) {
  const s = new SetSession({
    def: PUSHUP,
    content: CONTENT,
    cues: CUES,
    targetReps: reps.length,
  });
  s.update({ t: 0, events: [], snapshot: snap(0) });
  for (const r of reps) {
    s.update({
      t: r.countT,
      events: [{ type: 'REP_DONE', t: r.countT, rep: r }],
      snapshot: snap(r.countT),
    });
  }
  return s.finish(reps.at(-1)!.endT + 100);
}

describe('rep score lines and good form (DESIGN §6.4)', () => {
  const st = pushupSet([
    rep(1, [], 110),
    rep(2, [{ ruleId: 'pushup.hipSag', severity: 'warn' }], 130),
    rep(3, [], 70),
    rep(4, [{ ruleId: 'pushup.hipPike', severity: 'info' }], 95),
  ]);

  it('deductions add up to the engine score', () => {
    for (const r of st.repHistory) {
      const sum = r.deductions.reduce((a, d) => a + d.points, 0);
      expect(Math.round(Math.max(0, 100 - sum))).toBe(r.score);
    }
    expect(st.repHistory[1]!.deductions).toEqual([
      expect.objectContaining({ id: 'pushup.hipSag', points: 15, shown: true }),
    ]);
    // An info fault costs nothing and makes no line.
    expect(st.repHistory[3]!.deductions.map((d) => d.id)).toEqual(['rom']);
  });

  it('counted and good form are two numbers', () => {
    expect(st.summary!.confirmedReps).toBe(4);
    // Rep 2 sags, rep 3 is shallow (70 % < 75 %); 1 passes every check. The
    // hips of rep 4 were high by a rule on trial: no verdict (R23).
    expect(st.repHistory.map((r) => r.goodForm)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(st.repHistory.map((r) => r.assessed)).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(st.summary!.goodFormReps).toBe(1);
    expect(st.summary!.missed).toEqual([
      { n: 1, reason: 'unjudged', part: null, aspect: 'pushup.hipPike' },
    ]);
  });

  it('a fault the coach does not voice still shows in the score lines', () => {
    const s = new SetSession({ def: SQUAT, content: CONTENT, cues: CUES });
    s.update({ t: 0, events: [], snapshot: snap(0) });
    const r = rep(1, [{ ruleId: 'squat.torsoLean', severity: 'warn' }], 105);
    const v = s.update({
      t: 900,
      events: [{ type: 'REP_DONE', t: 900, rep: r }],
      snapshot: snap(900),
    }).lastRep!;
    expect(v.score).toBe(85);
    expect(v.deductions).toEqual([
      expect.objectContaining({ id: 'squat.torsoLean', shown: false }),
    ]);
    // Not shown → not in the checklist; and no praise for it either (R23).
    expect(v).toMatchObject({
      goodForm: false,
      assessed: false,
      unjudged: 'squat.torsoLean',
    });
  });

  it('names what the main correction is about', () => {
    const st2 = pushupSet([
      rep(1, [{ ruleId: 'pushup.hipSag', severity: 'warn' }], 110),
      rep(2, [{ ruleId: 'pushup.hipSag', severity: 'warn' }], 110),
    ]);
    expect(st2.summary!.mainCorrectionKey).toEqual({
      id: 'pushup.hipSag',
      severity: 'warn',
      count: 2,
    });
  });
});

describe('plan', () => {
  it('defaults to two sets with the exercise defaults', () => {
    expect(defaultPlan(SQUAT)).toEqual({
      sets: 2,
      reps: SQUAT.defaults.reps,
      holdSec: null,
      restSec: SQUAT.defaults.restSec,
    });
    expect(defaultPlan(PLANK)).toMatchObject({ reps: null, holdSec: 30 });
  });

  it('clamps user values', () => {
    expect(
      normalizePlan(SQUAT, { sets: 9, reps: 50, restSec: 1, holdSec: 5 })
    ).toEqual({ sets: 5, reps: 20, holdSec: null, restSec: 15 });
    expect(normalizePlan(PLANK, { sets: 0, holdSec: 500 })).toMatchObject({
      sets: 1,
      holdSec: 120,
      reps: null,
    });
  });
});

const result = (over: Partial<SetResult> = {}): SetResult => ({
  blind: {},
  repMs: null,
  mayMiss: null,
  counted: 8,
  unconfirmed: 0,
  assessed: 8,
  missed: [],
  source: 'camera',
  goodForm: 6,
  durationMs: 20_000,
  heldMs: null,
  hold: null,
  avgTempo: null,
  tempos: [{ downMs: 1000, holdMs: 200, upMs: 800 }],
  correction: null,
  skipped: false,
  ...over,
});

/** Ticks every 100 ms, as a page does. */
function run(w: Workout, from: number, to: number, opts?: TickOptions) {
  const cues: FlowCue[] = [];
  for (let t = from; t <= to; t += 100) cues.push(...w.tick(t, opts));
  return cues;
}
/** A workout whose first set began at 3000. */
function ready(plan: Partial<WorkoutPlan>) {
  const w = new Workout(SQUAT, plan);
  w.next(0);
  w.next(0);
  run(w, 0, 3000);
  expect(w.state().step).toBe('set');
  return w;
}

describe('Workout flow (MS-11)', () => {
  it('runs setup → precheck → 3-2-1 → set → rest → 3-2-1 → set → summary', () => {
    const w = new Workout(SQUAT, { sets: 2, reps: 8, restSec: 20 });
    const cues: FlowCue[] = [];
    expect(w.state().step).toBe('setup');
    cues.push(...w.next(0));
    expect(w.state().step).toBe('precheck');
    cues.push(...w.next(1000));
    expect(w.state()).toMatchObject({ step: 'countdown', countdown: 3 });
    for (let t = 1000; t <= 4000; t += 100) cues.push(...w.tick(t));
    expect(w.state().step).toBe('set');
    expect(w.stepStart()).toBe(1000 + 3 * COUNTDOWN_STEP_MS);
    cues.push(...w.finishSet(30_000, result()));
    expect(w.state()).toMatchObject({
      step: 'rest',
      setIndex: 1,
      rest: { remainingMs: 20_000, totalMs: 20_000 },
    });
    for (let t = 30_000; t <= 40_000; t += 500) cues.push(...w.tick(t));
    expect(w.state().rest!.remainingMs).toBe(10_000);
    for (let t = 40_500; t <= 50_000; t += 500) cues.push(...w.tick(t));
    expect(w.state()).toMatchObject({ step: 'countdown', countdown: 3 });
    for (let t = 50_100; t <= 53_000; t += 100) cues.push(...w.tick(t));
    expect(w.state().step).toBe('set');
    cues.push(...w.finishSet(80_000, result({ goodForm: 8 })));
    const st = w.state();
    expect(st.step).toBe('summary');
    expect(st.summary).toMatchObject({
      counted: 16,
      goodForm: 14,
      sets: [
        { counted: 8, goodForm: 6 },
        { counted: 8, goodForm: 8 },
      ],
    });
    expect(cues.map((c) => (c.kind === 'countdown' ? c.n : c.kind))).toEqual([
      3,
      2,
      1,
      'go',
      'restStart',
      'restOver',
      3,
      2,
      1,
      'go',
      'workoutDone',
    ]);
  });

  it('no "well done" when nothing was done', () => {
    const run = (counted: number) => {
      const w = new Workout(PUSHUP, { sets: 1 });
      w.skip(0);
      w.skip(0);
      w.skip(10);
      return w.finishSet(100, result({ counted, skipped: true }));
    };
    expect(run(0)).toEqual([]);
    expect(run(1)).toEqual([{ kind: 'workoutDone' }]);
  });

  it('every step can be skipped, and stop ends it', () => {
    const w = new Workout(PUSHUP);
    w.skip(0); // setup
    w.skip(0); // precheck
    w.skip(10); // countdown
    expect(w.state().step).toBe('set');
    w.finishSet(100, result({ skipped: true }));
    expect(w.state().step).toBe('rest');
    w.skip(200);
    expect(w.state().step).toBe('countdown');
    w.stop(300);
    expect(w.state().step).toBe('stopped');
    expect(w.tick(10_000)).toEqual([]);
    expect(w.finishSet(10_000, result())).toEqual([]);
  });

  it('scenario 14: after a long gap the workout waits, no set starts alone', () => {
    const w = ready({ sets: 3, restSec: 15 });
    w.finishSet(5000, result());
    // The phone slept through the rest: over, and waiting for a tap.
    const cues = w.tick(60_000);
    expect(cues.map((c) => c.kind)).toEqual(['restOver']);
    expect(w.state()).toMatchObject({
      step: 'rest',
      rest: { remainingMs: 0, elapsedMs: 55_000, waiting: true },
    });
    for (let t = 60_100; t < 70_000; t += 100) expect(w.tick(t)).toEqual([]);
    expect(w.skip(70_000).map((c) => c.kind)).toEqual([
      'restOver',
      'countdown',
    ]);
    run(w, 70_000, 73_000);
    expect(w.state().step).toBe('set');
    w.finishSet(80_000, result());
    w.endNow(81_000, 'early');
    // The rest really taken, next to the one planned.
    expect(w.state().summary!.sets[0]).toMatchObject({
      restPlannedMs: 15_000,
      restMs: 65_000,
    });
  });

  it('a set result comes from the set session', () => {
    const st = pushupSet([
      rep(1, [{ ruleId: 'pushup.hipSag', severity: 'warn' }], 110),
      rep(2, [], 110),
    ]);
    const r = setResult(st);
    expect(r).toMatchObject({ counted: 2, goodForm: 1, skipped: false });
    expect(r.tempos).toHaveLength(2);
    expect(r.correction).toMatchObject({ id: 'pushup.hipSag', count: 1 });
  });
});

describe('workout summary', () => {
  const sag = {
    text: 'Siết bụng: 20°, nên ≤ 15°',
    id: 'pushup.hipSag',
    severity: 'warn' as const,
    count: 3,
  };
  const shallow = {
    text: 'Hạ sâu hơn: 70%, nên ≥ 75%',
    id: 'rom',
    severity: 'rom' as const,
    count: 6,
  };

  it('picks the most serious correction, then the one in most sets', () => {
    const s = summarizeWorkout(
      [
        result({ correction: shallow }),
        result({ correction: { ...sag, text: 'Siết bụng: 22°, nên ≤ 15°' } }),
        result({ correction: sag }),
      ],
      'rep'
    );
    expect(s.correction).toBe('Siết bụng: 20°, nên ≤ 15°');
  });

  it('averages tempo over every rep', () => {
    const s = summarizeWorkout(
      [
        result({ tempos: [{ downMs: 1000, holdMs: 0, upMs: 1000 }] }),
        result({
          tempos: [
            { downMs: 2000, holdMs: 300, upMs: 500 },
            { downMs: 3000, holdMs: 300, upMs: 500 },
          ],
        }),
      ],
      'rep'
    );
    expect(s.avgTempo).toEqual({ downMs: 2000, holdMs: 200, upMs: 2000 / 3 });
    expect(s.correction).toBeNull();
  });

  it('adds up held time for holds', () => {
    const s = summarizeWorkout(
      [result({ heldMs: 30_000 }), result({ heldMs: 25_000 })],
      'hold'
    );
    expect(s.heldMs).toBe(55_000);
  });
});

describe('pause, rest and ending (SQ-4, ADR-0034)', () => {
  it('a pause stops the set clock and goes on after 3-2-1', () => {
    const w = ready({ sets: 2 });
    run(w, 3000, 10_000);
    w.pause(10_000);
    expect(run(w, 10_000, 60_000)).toEqual([]);
    expect(w.state()).toMatchObject({
      step: 'set',
      pause: { reason: 'tap', pausedMs: 50_000, resuming: null },
    });
    expect(w.skip(60_000)).toEqual([]);
    const cues = w.resume(60_000).concat(run(w, 60_000, 62_900));
    expect(cues).toEqual([
      { kind: 'countdown', n: 3 },
      { kind: 'countdown', n: 2 },
      { kind: 'countdown', n: 1 },
    ]);
    expect(w.state().pause!.resuming).toBe(1);
    // No second "go": the same set goes on, nothing starts over.
    expect(run(w, 63_000, 63_000)).toEqual([]);
    expect(w.state()).toMatchObject({ step: 'set', setIndex: 0, pause: null });
    expect(w.pausedMs).toBe(53_000);
    w.finishSet(70_000, result());
    w.endNow(71_000, 'early');
    expect(w.state().summary!.sets[0]!.pausedMs).toBe(53_000);
  });

  it('the set clock leaves pauses out once, not twice', () => {
    const w = ready({ sets: 2 });
    run(w, 3000, 10_000);
    expect(w.setElapsed(10_000)).toBe(7000);
    w.pause(10_000);
    run(w, 10_000, 40_000);
    // Still while paused, and while 3-2-1 leads back into the set.
    expect(w.setElapsed(40_000)).toBe(7000);
    w.resume(40_000);
    run(w, 40_000, 45_000);
    // Back in the set at 43 s; two more seconds since.
    expect(w.setElapsed(45_000)).toBe(9000);
    expect(w.setClock(45_000)).toBe(45_000 - w.pausedMs);
    w.finishSet(45_000, result());
    expect(w.setElapsed(46_000)).toBe(0);
  });

  it('ending in the middle of a set keeps it, and invents no rest', () => {
    const w = ready({ sets: 3 });
    run(w, 3000, 9000);
    w.pause(9000);
    run(w, 9000, 12_000);
    w.endNow(12_000, 'early', result({ counted: 4, skipped: true }));
    const s = w.state().summary!;
    expect(s).toMatchObject({ end: 'early', counted: 4 });
    expect(s.sets).toHaveLength(1);
    expect(s.sets[0]).toMatchObject({
      pausedMs: 3000,
      restMs: null,
      restPlannedMs: null,
    });
  });

  it('scenario 14: a call during a set pauses it where it was', () => {
    const w = ready({ sets: 2 });
    run(w, 3000, 9000);
    expect(w.tick(45_000)).toEqual([]);
    expect(w.state().pause).toMatchObject({ reason: 'gap', pausedMs: 36_000 });
    w.resume(50_000);
    run(w, 50_000, 53_000);
    expect(w.state().pause).toBeNull();
    // Awake again: 9 s were set, the rest was not.
    expect(53_000 - w.pausedMs - 3000).toBe(6000);
  });

  it('a gap during a countdown does not start the set; it counts again', () => {
    const w = new Workout(SQUAT, { sets: 1 });
    w.next(0);
    w.next(0);
    run(w, 0, 1500);
    expect(w.tick(20_000)).toEqual([]);
    expect(w.state()).toMatchObject({ step: 'countdown', countdown: null });
    expect(w.resume(21_000)).toEqual([{ kind: 'countdown', n: 3 }]);
    expect(run(w, 21_000, 24_000).at(-1)).toEqual({ kind: 'go' });
  });

  it('scenario 11: rest is as long as the person needs', () => {
    const w = ready({ sets: 2, restSec: 20 });
    w.finishSet(5000, result());
    run(w, 5000, 15_000);
    w.extendRest(15_000);
    expect(w.state().rest).toMatchObject({
      remainingMs: 40_000,
      totalMs: 50_000,
    });
    run(w, 15_000, 55_000);
    expect(w.state().step).toBe('countdown');
    // "Chưa sẵn sàng" while 3-2-1 runs: back to resting, 30 s more.
    w.extendRest(56_000);
    expect(w.state()).toMatchObject({
      step: 'rest',
      rest: { remainingMs: 30_000, elapsedMs: 51_000 },
    });
    run(w, 56_000, 86_000);
    expect(w.state().step).toBe('countdown');
    run(w, 86_000, 89_000);
    w.finishSet(95_000, result());
    expect(w.state().summary!.sets[0]).toMatchObject({
      restPlannedMs: 20_000,
      restMs: 81_000,
    });
  });

  it('more rest after the time is up counts from now', () => {
    const w = ready({ sets: 2, restSec: 15 });
    w.finishSet(5000, result());
    run(w, 5000, 30_000, { attended: false });
    // Nobody in the picture: no set starts in front of an empty room.
    expect(w.state()).toMatchObject({ step: 'rest', rest: { waiting: true } });
    w.extendRest(30_000);
    expect(w.state().rest).toMatchObject({
      remainingMs: 30_000,
      waiting: false,
    });
  });

  it('effort is kept with its set and never required', () => {
    const w = ready({ sets: 2, restSec: 15 });
    w.rate(0, 'easy'); // no set done yet: nothing to rate
    w.finishSet(5000, result());
    w.rate(0, 'hard');
    w.skip(6000);
    w.skip(6000);
    w.finishSet(9000, result());
    expect(w.state().summary!.sets.map((x) => x.effort)).toEqual([
      'hard',
      null,
    ]);
    // The same object until something changes: screens compare it.
    expect(w.state().summary).toBe(w.state().summary);
    w.rate(1, 'unsure');
    expect(w.state().summary!.sets[1]!.effort).toBe('unsure');
  });

  it('scenario 09: discomfort ends the workout, without a cheer', () => {
    const w = ready({ sets: 3 });
    w.finishSet(5000, result());
    expect(w.endNow(6000, 'discomfort')).toEqual([]);
    expect(w.state()).toMatchObject({
      step: 'summary',
      summary: { end: 'discomfort', counted: 8 },
    });
    expect(run(w, 6000, 120_000)).toEqual([]);
    // Reported only on the summary of a finished workout: same end.
    const done = ready({ sets: 1 });
    done.finishSet(5000, result());
    expect(done.state().summary!.end).toBe('done');
    done.endNow(6000, 'discomfort');
    expect(done.state().summary!.end).toBe('discomfort');
  });

  it('pain before the first set: "no camera" is remembered as such', () => {
    for (const source of ['camera', 'manual'] as const) {
      const w = new Workout(SQUAT, { sets: 2 }, source);
      w.next(0);
      w.endNow(100, 'discomfort');
      expect(w.state().summary).toMatchObject({ source, end: 'discomfort' });
    }
  });

  it('scenario 16: a set typed in is never shown as measured', () => {
    const s = summarizeWorkout([manualResult('rep', 10, 30_000)], 'rep');
    expect(s).toMatchObject({
      source: 'manual',
      counted: 10,
      assessed: 0,
      goodForm: 0,
      avgTempo: null,
    });
  });
});

describe('a hold over several sets (R23, third review)', () => {
  const sag = (value: number, count: number): SetResult['correction'] => ({
    id: 'plank.hipSag',
    severity: 'warn',
    count,
    text: `${value}°`,
    mean: { value, text: (v) => `${Math.round(v)}°` },
  });

  it('the degrees belong to the seconds said with them', () => {
    const s = summarizeWorkout(
      [
        result({ correction: sag(26, 20), heldMs: 20_000 }),
        result({ correction: sag(14, 5), heldMs: 20_000 }),
      ],
      'hold'
    );
    // (26 × 20 + 14 × 5) / 25, not the 14° of the last set.
    expect(s.correction).toBe('24°');
    expect(s.correctionSec).toBe(25);
  });

  it('a typed hold longer than any stretch without a pause is in pieces', () => {
    const paused = { ms: 8000, stretchMs: 12_000 };
    expect(manualResult('hold', 20, 20_000, paused).hold).toMatchObject({
      outMs: 8000,
      stops: {},
    });
    expect(manualResult('hold', 12, 20_000, paused).hold).toBeNull();
    expect(manualResult('hold', 20, 20_000).hold).toBeNull();
    expect(manualResult('rep', 20, 20_000, paused).hold).toBeNull();
  });

  it('knows the longest stretch without a pause', () => {
    const w = new Workout(PLANK, { sets: 1, holdSec: 20, restSec: 15 });
    let t = 0;
    for (; w.state().step !== 'set'; t += 100)
      if (w.state().step === 'countdown') w.tick(t);
      else w.next(t);
    const go = w.stepStart();
    // Longer without a tick is a page that slept: a pause of its own.
    const until = (end: number) => {
      for (; t < end; t += 100) w.tick(t);
    };
    until(go + 5000);
    w.pause(go + 5000);
    until(go + 9000);
    w.resume(go + 9000);
    while (w.isPaused) until(t + 100);
    expect(w.longestStretch(t)).toBe(5000);
    until(t + 9000);
    expect(w.longestStretch(t)).toBeGreaterThanOrEqual(9000);
    expect(w.longestStretch(t)).toBeLessThan(9200);
  });
});
