import { describe, expect, it } from '@jest/globals';
import type { RepRecord } from '@gfe/core';
import { SetSession } from '../session';
import {
  CONTENT,
  CUES,
  def,
  plannedSquat,
  REAL_NOISE,
  runSession,
  snap,
} from './helpers';

const SQUAT = def('squat');
const PUSHUP = def('pushup');
const PLANK = def('plank');

const even = (n: number) =>
  Array.from({ length: n }, () => ({ downMs: 900, upMs: 800 }));

describe('SetSession — counts (MS-1)', () => {
  const { states, session } = runSession(
    plannedSquat(even(6), { noise: REAL_NOISE }),
    {
      def: SQUAT,
      targetReps: 6,
    }
  );
  const final = session.state();

  it('counts confirmed reps against the target', () => {
    expect(final.reps).toMatchObject({ confirmed: 6, target: 6, left: 0 });
    expect(final.status).toBe('counting');
  });

  it('shows a number from the first rep, one step at a time (ADR-0020)', () => {
    const held = states.filter((s) => s.reps.held > 0);
    expect(held.length).toBeGreaterThan(0);
    for (const s of states) {
      expect(s.reps.shown).toBe(s.reps.confirmed + s.reps.held);
      expect(s.reps.withdrawn).toBeNull();
    }
    // The first shown number appears before the first confirmed rep.
    const firstShown = states.findIndex((s) => s.reps.shown > 0);
    const firstRep = states.findIndex((s) => s.reps.confirmed > 0);
    expect(firstShown).toBeLessThan(firstRep);
    // 0, 1, 2, … 6: never a step above one, never down.
    const steps = states
      .map((s, i) => s.reps.shown - (states[i - 1]?.reps.shown ?? 0))
      .filter((d) => d !== 0);
    expect(steps).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('gives each rep a score, tempo and a checklist', () => {
    expect(final.repHistory).toHaveLength(6);
    for (const r of final.repHistory) {
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(100);
      expect(r.checks.find((c) => c.id === 'rom')).toMatchObject({ ok: true });
      expect(r.liftMs).toBeGreaterThan(0);
    }
    // Squat rules are speak:false (FAULT_TAXONOMY): never in the checklist.
    expect(final.lastRep!.checks.map((c) => c.id)).toEqual(['rom']);
  });

  it('keeps a signal trace with a mark per confirmed rep in the window', () => {
    expect(final.signal.measure).toBe('knee');
    expect(final.signal.points.length).toBeGreaterThan(100);
    expect(final.signal.marks.map((m) => m.n)).toEqual(
      expect.arrayContaining([4, 5, 6])
    );
    expect(final.signal.rom).toEqual({ start: 175, target: 90 });
  });

  it('reports the movement phase', () => {
    const phases = new Set(states.map((s) => s.phase));
    for (const p of ['top', 'lowering', 'bottom', 'lifting']) {
      expect(phases.has(p as never)).toBe(true);
    }
  });

  it('reads every number once, at the frame it appears (ADR-0020)', () => {
    const lines = final.transcript;
    expect(lines.map((l) => l.rep)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const l of lines) {
      const at = states.find((s) => s.reps.shown === l.rep)!;
      expect(l.t).toBe(at.t);
    }
    // Held reps: the number alone. The engine confirms 3 at once
    // (ADR-0010); from there the line has its context.
    const opened = states.find((s) => s.reps.confirmed > 0)!.reps.confirmed;
    for (const l of lines.filter((x) => x.rep! < opened)) {
      expect(l.id).toBe('session.count.plain.01');
      expect(l.text).toMatch(/^(Một|Hai)\.$/);
    }
    expect(lines.at(-1)!.text).toMatch(/^Sáu\. /);
    expect(lines.find((l) => l.rep === 4)!.text).toMatch(/^Bốn\. /);
    // Context lines: 4 = two left, 5 = one left, 6 = done.
    expect(lines.find((l) => l.rep === 4)!.id).toMatch(/^session\.last\.two/);
    expect(lines.find((l) => l.rep === 5)!.id).toMatch(/^session\.last\.one/);
    expect(lines.find((l) => l.rep === 6)!.id).toMatch(/^session\.done/);
  });

  it('summarizes the set and runs the rest timer', () => {
    const t = final.t;
    const done = session.finish(t);
    expect(done.status).toBe('rest');
    expect(done.summary).toMatchObject({
      confirmedReps: 6,
      validReps: 6,
      timerMode: false,
    });
    expect(done.summary!.avgScore).toBeGreaterThan(50);
    expect(done.summary!.mainCorrection).toBeNull();
    expect(done.rest).toEqual({ remainingMs: 60_000, totalMs: 60_000 });
    expect(session.tick(t + 30_000).rest!.remainingMs).toBe(30_000);
    expect(session.tick(t + 61_000).status).toBe('restOver');
    expect(done.correction).toBeNull();
    expect(done.reps).toMatchObject({ shown: 6, held: 0, withdrawn: null });
    expect(done.summary!.unconfirmedReps).toBe(0);
  });
});

describe('SetSession — slowdown (ADR-0013)', () => {
  it('flags slowing when lifting slows ≥ 20 % on two reps in a row', () => {
    const plan = [
      ...even(4),
      { downMs: 900, upMs: 1250 },
      { downMs: 900, upMs: 1400 },
      { downMs: 900, upMs: 1500 },
    ];
    const { session } = runSession(plannedSquat(plan, { noise: REAL_NOISE }), {
      def: SQUAT,
      targetReps: 10,
    });
    const s = session.state();
    expect(s.reps.confirmed).toBe(7);
    expect(s.slowdown!.active).toBe(true);
    expect(s.slowdown!.message).toMatch(
      /^Đang chậm lại: lên \d,\d giây, đầu hiệp \d,\d giây$/
    );
    expect(s.transcript.some((l) => l.id.startsWith('session.slowing'))).toBe(
      true
    );
    // Only once: the slowing line marks the start of the slowdown.
    expect(
      s.transcript.filter((l) => l.id.startsWith('session.slowing'))
    ).toHaveLength(1);
  });

  it('stays quiet at an even tempo', () => {
    const { session } = runSession(
      plannedSquat(even(8), { noise: REAL_NOISE, seed: 9 }),
      {
        def: SQUAT,
        targetReps: 10,
      }
    );
    expect(session.state().slowdown!.active).toBe(false);
  });
});

describe('SetSession — one correction (MS-1)', () => {
  it('asks for depth with the measured and target ROM', () => {
    const plan = Array.from({ length: 5 }, () => ({
      downMs: 900,
      upMs: 800,
      bottomKnee: 118,
    }));
    const { session, states } = runSession(
      plannedSquat(plan, { noise: REAL_NOISE }),
      {
        def: SQUAT,
      }
    );
    const withCorr = states.filter((s) => s.correction !== null);
    expect(withCorr.length).toBeGreaterThan(0);
    const c = withCorr.at(-1)!.correction!;
    expect(c.kind).toBe('rom');
    expect(c.text).toMatch(/^Hạ sâu hơn: \d+%, nên ≥ 80%$/);
    const done = session.finish();
    expect(done.summary!.mainCorrection).toMatch(
      /^Hạ sâu hơn: \d+%, nên ≥ 80%$/
    );
    expect(done.lastRep!.checks.find((x) => x.id === 'rom')!.ok).toBe(false);
  });

  it('puts safety first and never drops a safety line', () => {
    const s = new SetSession({ def: PLANK, content: CONTENT, cues: CUES });
    s.update({ t: 0, events: [], snapshot: snap(0) });
    s.update({
      t: 100,
      events: [
        {
          type: 'FORM_FAULT',
          t: 100,
          ruleId: 'plank.hipSag',
          severity: 'warn',
          cueConcept: 'hips-up',
          value: 14.2,
          announce: true,
        },
      ],
      snapshot: snap(100),
    });
    expect(s.state().correction).toMatchObject({
      kind: 'form',
      ruleId: 'plank.hipSag',
    });
    expect(s.state().correction!.text).toBe(
      'Siết bụng, nâng hông lên thẳng hàng: 14°, nên ≤ 12°'
    );
    // A danger fault replaces the warning at once (no 3 s wait).
    const st = s.update({
      t: 600,
      events: [
        {
          type: 'FORM_FAULT',
          t: 600,
          ruleId: 'plank.hipSagSevere',
          severity: 'danger',
          cueConcept: 'hips-up-now',
          value: 27,
          announce: true,
        },
      ],
      snapshot: snap(600),
    });
    expect(st.correction).toMatchObject({ kind: 'safety', severity: 'danger' });
    expect(st.coach).toMatchObject({ priority: 'safety' });
    expect(st.coach!.text).toMatch(/^Dừng lại chút\. /);
  });

  it('lets a safety line take the rep line of the same frame', () => {
    const rep: RepRecord = {
      index: 0,
      startT: 0,
      endT: 900,
      countT: 900,
      durationMs: 900,
      outcome: 'valid',
      formScore: 100,
      romPct: 100,
      romAngle: 80,
      tempo: { downMs: 400, bottomMs: 100, upMs: 400 },
      romLeftPct: null,
      romRightPct: null,
      faults: [],
      slow: false,
    };
    const pushupDanger = {
      ...PUSHUP,
      formRules: [
        ...PUSHUP.formRules,
        {
          id: 'pushup.test',
          type: 'lineDeviation' as const,
          points: ['shoulder', 'hip', 'ankle'] as ['shoulder', 'hip', 'ankle'],
          maxDeg: 30,
          severity: 'danger' as const,
          cueConcept: 'hips-up-now',
        },
      ],
    };
    const s2 = new SetSession({
      def: pushupDanger,
      content: CONTENT,
      cues: CUES,
      targetReps: 8,
    });
    s2.update({ t: 0, events: [], snapshot: snap(0) });
    const st = s2.update({
      t: 900,
      events: [
        { type: 'REP_DONE', t: 900, rep },
        {
          type: 'FORM_FAULT',
          t: 900,
          ruleId: 'pushup.test',
          severity: 'danger',
          cueConcept: 'hips-up-now',
          value: 33,
          announce: true,
        },
      ],
      snapshot: snap(900),
    });
    expect(st.transcript).toHaveLength(1);
    expect(st.transcript[0]!.priority).toBe('safety');
    expect(st.reps.confirmed).toBe(1);
  });

  it('never shows faults the taxonomy marks as not speakable', () => {
    const s = new SetSession({ def: SQUAT, content: CONTENT, cues: CUES });
    s.update({ t: 0, events: [], snapshot: snap(0) });
    const st = s.update({
      t: 100,
      events: [
        {
          type: 'FORM_FAULT',
          t: 100,
          ruleId: 'squat.torsoLean',
          severity: 'warn',
          cueConcept: 'chest-up',
          value: 50,
          announce: false,
        },
      ],
      snapshot: snap(100),
    });
    expect(st.correction).toBeNull();
  });
});

describe('SetSession — pushup.hipPike is silent (PREREG-R19 D1)', () => {
  const fault = (t: number, announce: boolean) =>
    ({
      type: 'FORM_FAULT',
      t,
      ruleId: 'pushup.hipPike',
      severity: 'info',
      cueConcept: 'hips-down',
      value: 28,
      announce,
    }) as const;

  it('the content marks the rule speak: false, the sag rule keeps its voice', () => {
    const rule = (id: string) => PUSHUP.formRules.find((r) => r.id === id)!;
    expect(rule('pushup.hipPike').speak).toBe(false);
    expect(rule('pushup.hipSag').speak).not.toBe(false);
  });

  it('never says or shows it, whatever the engine event carries', () => {
    const s = new SetSession({ def: PUSHUP, content: CONTENT, cues: CUES });
    s.update({ t: 0, events: [], snapshot: snap(0) });
    for (const [t, announce] of [
      [100, false],
      [4000, true],
    ] as const) {
      const st = s.update({
        t,
        events: [fault(t, announce)],
        snapshot: snap(t),
      });
      expect(st.correction).toBeNull();
      expect(st.transcript).toEqual([]);
    }
  });

  it('keeps it in the written record of the rep, off the checklist', () => {
    const s = new SetSession({ def: PUSHUP, content: CONTENT, cues: CUES });
    s.update({ t: 0, events: [], snapshot: snap(0) });
    const rep: RepRecord = {
      index: 1,
      startT: 1000,
      endT: 2600,
      countT: 2600,
      durationMs: 1600,
      outcome: 'valid',
      formScore: 100,
      romPct: 100,
      romAngle: 0.5,
      tempo: { downMs: 700, bottomMs: 100, upMs: 800 },
      romLeftPct: null,
      romRightPct: null,
      faults: [{ ruleId: 'pushup.hipPike', severity: 'info' }],
      slow: false,
    };
    const st = s.update({
      t: 2600,
      events: [fault(1800, false), { type: 'REP_DONE', t: 2600, rep }],
      snapshot: snap(2600),
    });
    const said = st.transcript.map((l) => l.text).join(' ');
    expect(said).not.toContain(CUES['hips-down']!.vi);
    const row = st.repHistory[0]!;
    expect(row.checks.map((c) => c.id)).not.toContain('pushup.hipPike');
    expect(row.checks.map((c) => c.id)).toContain('pushup.hipSag');
    expect(st.correction).toBeNull();
  });
});

describe('SetSession — support zone (MS-8)', () => {
  it('switches to timer mode below f_min and says why', () => {
    const s = new SetSession({ def: SQUAT, content: CONTENT, cues: CUES });
    let st = s.update({ t: 0, events: [], snapshot: snap(0) });
    for (let t = 200; t <= 5000; t += 200)
      st = s.update({ t, events: [], snapshot: snap(t) });
    expect(st.support.fps).toBeCloseTo(5, 1);
    expect(st.support.timerMode).toBe(true);
    expect(st.support.reason).toBe('lowFps');
    expect(st.support.message).toBe(
      'Máy đang xử lý 5,0 khung/s, dưới 7,5 khung/s cần để đếm chuẩn. Chuyển sang hẹn giờ.'
    );
    expect(st.elapsedMs).toBe(5000);
  });

  it('stays in rep mode at 10 frames/s', () => {
    const s = new SetSession({ def: SQUAT, content: CONTENT, cues: CUES });
    let st = s.update({ t: 0, events: [], snapshot: snap(0) });
    for (let t = 100; t <= 6000; t += 100)
      st = s.update({ t, events: [], snapshot: snap(t) });
    expect(st.support.timerMode).toBe(false);
    expect(st.support.fps).toBeCloseTo(10, 1);
  });

  it('switches to timer mode on SIGNAL_TOO_NOISY', () => {
    const s = new SetSession({
      def: SQUAT,
      content: CONTENT,
      cues: CUES,
      locale: 'en',
    });
    s.update({ t: 0, events: [], snapshot: snap(0) });
    const st = s.update({
      t: 100,
      events: [
        {
          type: 'SIGNAL_TOO_NOISY',
          t: 100,
          measure: 'knee',
          jitter: 50,
          limit: 42,
        },
      ],
      snapshot: snap(100),
    });
    expect(st.support).toMatchObject({ timerMode: true, reason: 'noisy' });
    expect(st.support.message).toMatch(/too shaky/);
  });

  it('does not count time before the set is armed', () => {
    const s = new SetSession({ def: SQUAT, content: CONTENT, cues: CUES });
    s.update({ t: 0, events: [], snapshot: snap(0, { armed: false }) });
    expect(s.state().status).toBe('ready');
    s.update({ t: 1000, events: [], snapshot: snap(1000) });
    s.update({ t: 1500, events: [], snapshot: snap(1500) });
    expect(s.state()).toMatchObject({ status: 'counting', elapsedMs: 500 });
  });
});

describe('SetSession — holds', () => {
  it('tracks the hold and says the half and done lines', () => {
    const s = new SetSession({
      def: PLANK,
      content: CONTENT,
      cues: CUES,
      targetHoldMs: 10_000,
    });
    s.update({ t: 0, events: [], snapshot: snap(0) });
    s.update({
      t: 5000,
      events: [],
      snapshot: snap(5000, {
        hold: { holding: true, heldMs: 5000, breaks: 0 },
      }),
    });
    const st = s.update({
      t: 10_000,
      events: [{ type: 'HOLD_TARGET', t: 10_000, heldMs: 10_000 }],
      snapshot: snap(10_000, {
        hold: { holding: true, heldMs: 10_000, breaks: 0 },
      }),
    });
    expect(st.hold).toEqual({
      heldMs: 10_000,
      targetMs: 10_000,
      holding: true,
      stopped: false,
    });
    expect(st.phase).toBe('hold');
    expect(st.transcript.map((l) => l.id)).toEqual([
      'session.hold.half.01',
      'session.hold.done.02',
    ]);
    expect(st.reps.target).toBeNull();
  });
});
