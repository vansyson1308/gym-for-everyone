import { describe, expect, it } from '@jest/globals';
import { scoreRep, type RepRecord, type Severity } from '@gfe/core';
import { SetSession } from '../session';
import {
  COUNTDOWN_STEP_MS,
  defaultPlan,
  normalizePlan,
  setResult,
  summarizeWorkout,
  Workout,
  type FlowCue,
  type SetResult,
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
    // Rep 2 sags, rep 3 is shallow (70 % < 75 %); 1 and 4 pass every check.
    expect(st.repHistory.map((r) => r.goodForm)).toEqual([
      true,
      false,
      false,
      true,
    ]);
    expect(st.summary!.goodFormReps).toBe(2);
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
    // Not shown → not in the checklist → the rep still has good form.
    expect(v.goodForm).toBe(true);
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
  counted: 8,
  goodForm: 6,
  durationMs: 20_000,
  heldMs: null,
  avgTempo: null,
  tempos: [{ downMs: 1000, holdMs: 200, upMs: 800 }],
  correction: null,
  skipped: false,
  ...over,
});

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
    cues.push(...w.tick(40_000));
    expect(w.state().rest!.remainingMs).toBe(10_000);
    cues.push(...w.tick(50_000));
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

  it('a long gap crosses rest and countdown in one tick', () => {
    const w = new Workout(SQUAT, { sets: 3, restSec: 15 });
    w.next(0);
    w.next(0);
    w.tick(3000);
    w.finishSet(5000, result());
    const cues = w.tick(60_000);
    expect(w.state().step).toBe('set');
    expect(cues.map((c) => c.kind)).toEqual(['restOver', 'countdown', 'go']);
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
