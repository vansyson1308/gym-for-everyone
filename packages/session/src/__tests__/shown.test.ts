/**
 * ADR-0020: the number on the screen and in the coach's count is the
 * confirmed count plus the cycles the engine still holds. Event-level
 * tests of every rule (the engine is not involved: its events are given).
 */
import { describe, expect, it } from '@jest/globals';
import type { EngineEvent, RepRecord } from '@gfe/core';
import {
  bareCountLine,
  checkSessionContent,
  type SessionContent,
} from '../coach';
import { HELD_PATIENCE_MS, SetSession, WITHDRAW_NOTE_MS } from '../session';
import { CONTENT, CUES, def, snap } from './helpers';

const SQUAT = def('squat');

const rep = (i: number, startT: number, endT: number): RepRecord => ({
  index: i,
  startT,
  endT,
  countT: endT,
  durationMs: endT - startT,
  outcome: 'valid',
  formScore: 100,
  romPct: 100,
  romAngle: 90,
  tempo: { downMs: 400, bottomMs: 100, upMs: 400 },
  romLeftPct: null,
  romRightPct: null,
  faults: [],
  slow: false,
});

const pending = (t: number, held: number, counted = 0): EngineEvent => ({
  type: 'REP_PENDING',
  t,
  held,
  shown: counted + held,
  startT: t - 900,
  endT: t,
});
const cancelled = (t: number, dropped: number, counted = 0): EngineEvent => ({
  type: 'REP_CANCELLED',
  t,
  dropped,
  shown: counted,
});
const done = (t: number, r: RepRecord): EngineEvent => ({
  type: 'REP_DONE',
  t,
  rep: r,
});
const phase = (t: number, p: string): EngineEvent => ({
  type: 'PHASE',
  t,
  phase: p,
});

function make(opts: { targetReps?: number | null; showHeld?: boolean } = {}) {
  const s = new SetSession({
    def: SQUAT,
    content: CONTENT,
    cues: CUES,
    targetReps: opts.targetReps ?? 5,
    ...(opts.showHeld !== undefined ? { showHeld: opts.showHeld } : {}),
  });
  const at = (t: number, ...events: EngineEvent[]) =>
    s.update({ t, events, snapshot: snap(t) });
  at(0);
  return { s, at };
}

/** Squat with a rule of severity danger, and that fault. */
const DANGER_SQUAT = {
  ...SQUAT,
  formRules: [
    ...SQUAT.formRules,
    {
      id: 'squat.test',
      type: 'lineDeviation' as const,
      points: ['shoulder', 'hip', 'ankle'] as ['shoulder', 'hip', 'ankle'],
      maxDeg: 30,
      severity: 'danger' as const,
      cueConcept: 'chest-up',
    },
  ],
};
const dangerFault = (t: number) => ({
  type: 'FORM_FAULT' as const,
  t,
  ruleId: 'squat.test',
  severity: 'danger' as const,
  cueConcept: 'chest-up',
  value: 40,
  announce: true,
});

describe('shown count (ADR-0020)', () => {
  it('counts and speaks from the first held cycle; nothing twice', () => {
    const { at } = make();
    let st = at(1000, pending(1000, 1));
    expect(st.reps).toMatchObject({ confirmed: 0, shown: 1, held: 1 });
    expect(st.transcript).toHaveLength(1);
    expect(st.transcript[0]).toMatchObject({
      id: 'session.count.plain.01',
      text: 'Một.',
      rep: 1,
      t: 1000,
    });
    st = at(2000, pending(2000, 2));
    expect(st.reps).toMatchObject({ confirmed: 0, shown: 2, held: 2 });
    expect(st.coach).toMatchObject({ text: 'Hai.', rep: 2, t: 2000 });
    // The set opens on the third cycle: three reps confirmed in one frame.
    st = at(
      3000,
      done(3000, rep(0, 100, 1000)),
      done(3000, rep(1, 1100, 2000)),
      done(3000, rep(2, 2100, 3000))
    );
    expect(st.reps).toMatchObject({ confirmed: 3, shown: 3, held: 0 });
    expect(st.transcript.map((l) => l.rep)).toEqual([1, 2, 3]);
    // Rep 3 of 5: confirmed, so the line has its context ("Ba. Còn hai.").
    expect(st.coach!.id).toMatch(/^session\.last\.two/);
    expect(st.coach!.text).toMatch(/^Ba\. /);
    expect(st.repHistory.map((r) => r.n)).toEqual([1, 2, 3]);
  });

  it('opens on the second cycle: "Một." then the line of rep 2', () => {
    const { at } = make({ targetReps: 10 });
    at(1000, pending(1000, 1));
    const st = at(
      2000,
      done(2000, rep(0, 100, 1000)),
      done(2000, rep(1, 1100, 2000))
    );
    expect(st.reps).toMatchObject({ confirmed: 2, shown: 2, held: 0 });
    expect(st.transcript.map((l) => l.rep)).toEqual([1, 2]);
    expect(st.transcript[1]!.text).toMatch(/^Hai\./);
  });

  it('says nothing when held cycles are confirmed and the number stays', () => {
    const { at } = make({ targetReps: 10 });
    at(1000, pending(1000, 1));
    at(2000, pending(2000, 2));
    at(3000, pending(3000, 3));
    const st = at(
      3100,
      done(3100, rep(0, 100, 1000)),
      done(3100, rep(1, 1100, 2000)),
      done(3100, rep(2, 2100, 3000))
    );
    expect(st.reps).toMatchObject({ confirmed: 3, shown: 3, held: 0 });
    expect(st.transcript.map((l) => l.rep)).toEqual([1, 2, 3]);
    expect(st.transcript.every((l) => l.id === 'session.count.plain.01')).toBe(
      true
    );
  });

  it('keeps the number when the engine cancels and the person goes on', () => {
    const { at } = make({ targetReps: 10 });
    at(1000, pending(1000, 1));
    let st = at(2000, cancelled(2000, 1));
    expect(st.reps).toMatchObject({ shown: 1, held: 1, withdrawn: null });
    at(2400, phase(2400, 'down'));
    // The engine's new chain catches up in silence…
    st = at(3200, pending(3200, 1));
    expect(st.reps).toMatchObject({ shown: 1, held: 1, withdrawn: null });
    expect(st.transcript.map((l) => l.rep)).toEqual([1]);
    // …then the count goes on.
    at(3600, phase(3600, 'down'));
    st = at(4200, pending(4200, 2));
    expect(st.reps).toMatchObject({ shown: 2, held: 2 });
    expect(st.transcript.map((l) => l.text)).toEqual(['Một.', 'Hai.']);
  });

  it('takes an unconfirmed number back after the patience and says so', () => {
    const { at } = make({ targetReps: 10 });
    at(1000, pending(1000, 1));
    let st = at(1000 + HELD_PATIENCE_MS - 1);
    expect(st.reps).toMatchObject({ shown: 1, withdrawn: null });
    const t = 1000 + HELD_PATIENCE_MS;
    st = at(t);
    expect(st.reps).toMatchObject({
      confirmed: 0,
      shown: 0,
      held: 0,
      withdrawn: { t, from: 1, to: 0 },
    });
    // ADR-0028: the withdrawal is spoken on the same frame, in the words of
    // the screen's note; the transcript keeps what was said.
    expect(st.transcript.map((l) => l.rep)).toEqual([1, null]);
    expect(st.coach).toMatchObject({
      id: 'session.recount.01',
      text: 'Chưa rõ nhịp, mình đếm lại nhé.',
      priority: 'normal',
      t,
      rep: null,
    });
    // The note goes away by itself.
    st = at(t + WITHDRAW_NOTE_MS - 1);
    expect(st.reps.withdrawn).not.toBeNull();
    st = at(t + WITHDRAW_NOTE_MS);
    expect(st.reps.withdrawn).toBeNull();
    // Counting again from one: "Một." is said again (the first was withdrawn).
    st = at(t + 5000, pending(t + 5000, 1));
    expect(st.reps).toMatchObject({ shown: 1, held: 1 });
    expect(st.transcript.map((l) => l.text)).toEqual([
      'Một.',
      'Chưa rõ nhịp, mình đếm lại nhé.',
      'Một.',
    ]);
  });

  it('drops the note as soon as the count goes up again', () => {
    const { at } = make({ targetReps: 10 });
    at(1000, pending(1000, 1));
    const t = 1000 + HELD_PATIENCE_MS;
    expect(at(t).reps.withdrawn).not.toBeNull();
    // A new rep one second later, inside the note's 3 s.
    const st = at(t + 1000, cancelled(t + 1000, 1), pending(t + 1000, 1));
    expect(st.reps).toMatchObject({ shown: 1, held: 1, withdrawn: null });
    expect(st.coach).toMatchObject({ text: 'Một.', t: t + 1000 });
  });

  it('waits longer while the person is in the next cycle (PHASE)', () => {
    const { at } = make({ targetReps: 10 });
    at(1000, pending(1000, 1));
    at(3000, phase(3000, 'down'));
    // Coming back up to the rest phase is not a new sign of effort.
    at(3500, phase(3500, 'up'));
    let st = at(1000 + HELD_PATIENCE_MS + 500);
    expect(st.reps.shown).toBe(1);
    st = at(3000 + HELD_PATIENCE_MS - 1);
    expect(st.reps.shown).toBe(1);
    st = at(3000 + HELD_PATIENCE_MS);
    expect(st.reps).toMatchObject({ shown: 0, withdrawn: { from: 1, to: 0 } });
  });

  it('does not take confirmed reps back, whatever the wait', () => {
    const { at } = make({ targetReps: 10 });
    at(1000, pending(1000, 1));
    at(2000, done(2000, rep(0, 100, 1000)), done(2000, rep(1, 1100, 2000)));
    const st = at(60_000);
    expect(st.reps).toMatchObject({ confirmed: 2, shown: 2, withdrawn: null });
  });

  it('follows the engine again after a withdrawal (a step above one)', () => {
    const { at } = make({ targetReps: 10 });
    at(1000, pending(1000, 1));
    at(1000 + HELD_PATIENCE_MS);
    // A very slow second cycle: the engine still held the first.
    const st = at(6000, pending(6000, 2));
    expect(st.reps).toMatchObject({ shown: 2, held: 2 });
    expect(st.transcript.map((l) => l.text)).toEqual([
      'Một.',
      'Chưa rõ nhịp, mình đếm lại nhé.',
      'Hai.',
    ]);
  });

  it('withdraws a held number on top of confirmed reps only down to them', () => {
    const { at } = make({ targetReps: 10 });
    at(1000, pending(1000, 1));
    at(2000, done(2000, rep(0, 100, 1000)), done(2000, rep(1, 1100, 2000)));
    // After a long rest the engine holds the next cycle again.
    at(20_000, pending(20_000, 1, 2));
    let st = at(20_100);
    expect(st.reps).toMatchObject({ confirmed: 2, shown: 3, held: 1 });
    st = at(20_000 + HELD_PATIENCE_MS);
    expect(st.reps).toMatchObject({
      confirmed: 2,
      shown: 2,
      withdrawn: { from: 3, to: 2 },
    });
  });

  it('ends a set on confirmed reps and reports what was only shown', () => {
    const { s, at } = make({ targetReps: 10 });
    at(1000, pending(1000, 1));
    at(2000, pending(2000, 2));
    const end = s.finish(2500);
    expect(end.reps).toMatchObject({ confirmed: 0, shown: 0, held: 0 });
    expect(end.coach).toBeNull();
    expect(end.summary).toMatchObject({
      confirmedReps: 0,
      unconfirmedReps: 2,
    });
  });

  it('lets a safety line take the count of the same frame', () => {
    const s = new SetSession({
      def: DANGER_SQUAT,
      content: CONTENT,
      cues: CUES,
    });
    s.update({ t: 0, events: [], snapshot: snap(0) });
    const st = s.update({
      t: 1000,
      events: [pending(1000, 1), dangerFault(1000)],
      snapshot: snap(1000),
    });
    expect(st.reps.shown).toBe(1);
    expect(st.transcript).toHaveLength(1);
    expect(st.transcript[0]!.priority).toBe('safety');
    // The number was never heard, so there is nothing to correct (ADR-0028).
    const t = 1000 + HELD_PATIENCE_MS;
    const back = s.update({ t, events: [], snapshot: snap(t) });
    expect(back.reps.withdrawn).toMatchObject({ from: 1, to: 0 });
    expect(back.transcript).toHaveLength(1);
  });

  it('lets a safety line of the same frame replace the correction', () => {
    const s = new SetSession({
      def: DANGER_SQUAT,
      content: CONTENT,
      cues: CUES,
    });
    s.update({ t: 0, events: [], snapshot: snap(0) });
    s.update({ t: 1000, events: [pending(1000, 1)], snapshot: snap(1000) });
    const t = 1000 + HELD_PATIENCE_MS;
    const st = s.update({ t, events: [dangerFault(t)], snapshot: snap(t) });
    expect(st.reps.withdrawn).toMatchObject({ from: 1, to: 0 });
    expect(st.transcript.map((l) => l.priority)).toEqual(['normal', 'safety']);
  });

  it('marks held reps on the signal trace', () => {
    const { at } = make({ targetReps: 10 });
    at(1000, pending(1000, 1));
    const st = at(2000, pending(2000, 2));
    expect(st.signal.marks).toEqual([
      { t: 1000, n: 1, held: true },
      { t: 2000, n: 2, held: true },
    ]);
  });

  it('showHeld: false shows and speaks confirmed reps only', () => {
    const { at } = make({ targetReps: 10, showHeld: false });
    let st = at(1000, pending(1000, 1));
    expect(st.reps).toMatchObject({ shown: 0, held: 0 });
    expect(st.transcript).toHaveLength(0);
    st = at(
      2000,
      done(2000, rep(0, 100, 1000)),
      done(2000, rep(1, 1100, 2000))
    );
    expect(st.reps).toMatchObject({ confirmed: 2, shown: 2 });
    expect(st.transcript.map((l) => l.rep)).toEqual([2]);
  });
});

describe('number-only count line', () => {
  it('is in the content, with a clip-friendly text', () => {
    const l = bareCountLine(CONTENT);
    expect(l.when).toBe('plain');
    expect(l.text).toEqual({ vi: '{n}.', en: '{n}.' });
  });

  it('is required by the content check', () => {
    const without: SessionContent = {
      ...CONTENT,
      lines: CONTENT.lines.filter((l) => l.text.vi.trim() !== '{n}.'),
    };
    expect(checkSessionContent(CONTENT)).toEqual([]);
    expect(checkSessionContent(without)).toContain(
      'no number-only count line ("{n}.") in context plain'
    );
    expect(() => bareCountLine(without)).toThrow(/number-only/);
  });
});
