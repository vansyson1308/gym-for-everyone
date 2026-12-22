/**
 * ADR-0030 (R19): a squat cycle is a rep only if the hips really go down.
 * In the front view the squat signal is the hips' height above the ankles,
 * so a standing person who lifts a foot shortens it like a squat does. The
 * signal declares `hipDrop`: the mid-hip must travel down at least that
 * share of the person's leg length, for every cycle, before and after the
 * set opens.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { BodyUnits } from '../bodyUnits';
import { checkExerciseDef } from '../checkExercise';
import { RepCounter, type CycleTrace, type PendingChange } from '../counter';
import { ExerciseEngine, type EngineEvent } from '../engine';
import type { CounterSignal, ExerciseDef } from '../exercise';
import type { PoseFrame } from '../pose';
import { SOURCE_JOINTS, sourceSupport } from '../sources';
import { JOINT_INDEX } from '../joints';
import { footLiftFrames, frontPulseFrames, squatFrames } from './helpers';

const ROOT = path.resolve(__dirname, '../../../..');
const squat: ExerciseDef = JSON.parse(
  readFileSync(path.join(ROOT, 'content/exercises/squat.json'), 'utf8')
);
const FRONT = squat.counter!.signals.front![0]!;

/** The squat as it was before R19: no signal asks for a hip drop. */
function withoutHipDrop(def: ExerciseDef): ExerciseDef {
  const out = structuredClone(def);
  for (const list of Object.values(out.counter!.signals)) {
    for (const s of list ?? []) delete s.hipDrop;
  }
  return out;
}
const before = withoutHipDrop(squat);

function run(def: ExerciseDef, frames: readonly PoseFrame[]) {
  const traces: CycleTrace[] = [];
  const engine = new ExerciseEngine(def, { onCycle: (c) => traces.push(c) });
  const events: EngineEvent[] = frames.flatMap((f) => engine.process(f));
  const seq = events.flatMap((e) =>
    e.type === 'REP_DONE'
      ? [`done ${e.rep.index}`]
      : e.type === 'REP_PENDING'
        ? [`pending ${e.shown}`]
        : e.type === 'REP_CANCELLED'
          ? [`cancel ${e.shown}`]
          : []
  );
  return {
    reps: events.filter((e) => e.type === 'REP_DONE').length,
    seq,
    traces,
  };
}

describe('squat content declares the hip drop (ADR-0030)', () => {
  it('for the front-view hip height signal only, in leg lengths', () => {
    expect(FRONT.measure).toBe('hipHeight');
    expect(FRONT.hipDrop?.unit).toBe('leg');
    expect(FRONT.hipDrop?.min).toBe(0.05);
    // Half of what the shallowest countable cycle asks of the hips.
    expect(FRONT.hipDrop!.min).toBeLessThanOrEqual(0.5 * FRONT.minAmplitude);
    expect(squat.counter!.signals.side![0]!.hipDrop).toBeUndefined();
    expect(checkExerciseDef(squat)).toEqual([]);
  });

  it('a bound that refuses nothing is a content error', () => {
    const def = structuredClone(squat);
    def.counter!.signals.front![0]!.hipDrop!.min = 0;
    expect(checkExerciseDef(def).join('\n')).toMatch(/hipDrop\.min/);
  });
});

describe('front view: a lifted foot is not a squat', () => {
  it('standing still and lifting one foot at a time counts nothing', () => {
    // Ten lifts, left and right in turn, one every 1.2 s, the ankle 0.12
    // of the image height up; hips and shoulders do not move.
    const frames = footLiftFrames({ lifts: 10 });
    const was = run(before, frames);
    // Before R19 every lift was a cycle and the fourth opened a set.
    expect(was.reps).toBe(10);
    expect(was.traces).toHaveLength(10);
    for (const c of was.traces) {
      expect(c.key).toBe('front:0');
      expect(c.amplitude).toBeGreaterThan(FRONT.minAmplitude);
      expect(Math.abs(c.hipDrop / c.legUnit)).toBeLessThan(0.001);
    }
    const now = run(squat, frames);
    expect(now.reps).toBe(0);
    expect(now.seq).toEqual([]);
    expect(now.traces).toHaveLength(10);
    for (const c of now.traces) {
      expect(c.hipDropRefused).toBe(true);
      expect(c.hipDropRatio).toBeLessThan(0.001);
      expect(c.chainLength).toBe(0);
    }
  });

  it.each([
    [0.11, 500],
    [0.13, 500],
    [0.15, 800],
  ])('nor with the foot %d of the image up for %d ms', (liftHeight, liftMs) => {
    const frames = footLiftFrames({ lifts: 10, liftHeight, liftMs });
    expect(run(before, frames).reps).toBeGreaterThan(0);
    expect(run(squat, frames).reps).toBe(0);
  });

  it.each([0.002, 0.004, 0.006])('nor with landmark noise σ %d', (noise) => {
    for (const seed of [1, 2, 3]) {
      const frames = footLiftFrames({ lifts: 10, noise, seed });
      expect(run(squat, frames).reps).toBe(0);
    }
  });

  it('squats and then foot lifts count the squats exactly', () => {
    const frames = footLiftFrames({ squats: 5, lifts: 3 });
    // Before R19 the set was open, so every lift was one more rep.
    expect(run(before, frames).reps).toBe(8);
    const now = run(squat, frames);
    expect(now.reps).toBe(5);
    const lifts = now.traces.slice(5);
    expect(lifts).toHaveLength(3);
    for (const c of lifts) {
      expect(c.setOpen).toBe(true);
      expect(c.hipDropRefused).toBe(true);
    }
    for (const c of now.traces.slice(0, 5)) {
      expect(c.hipDropRefused).toBe(false);
      expect(c.hipDropRatio).toBeGreaterThan(0.4);
    }
  });

  it('a lift inside the set leaves the set open for the next squat', () => {
    const frames = footLiftFrames({ squats: 4, lifts: 1, squatsAfter: 2 });
    const now = run(squat, frames);
    expect(now.reps).toBe(6);
    // Reps 5 and 6 are counted as they end: no new set had to open.
    expect(now.seq.slice(-2)).toEqual(['done 5', 'done 6']);
    expect(now.seq.filter((s) => s.startsWith('cancel'))).toEqual([]);
  });

  it('lifts do not keep a finished set alive', () => {
    // Six lifts last 7.2 s, longer than a set stays open without a rep.
    const frames = footLiftFrames({ squats: 4, lifts: 6, squatsAfter: 1 });
    // Before R19 the lifts were reps, so the squat after them was one more.
    expect(run(before, frames).reps).toBe(11);
    const now = run(squat, frames);
    expect(now.reps).toBe(4);
    // The lone squat after the pause is shown and withdrawn, as any is.
    expect(now.seq.slice(-2)).toEqual(['pending 5', 'cancel 4']);
  });

  it('a lift between the first squats breaks the held chain', () => {
    // As a cycle from another start posture does (ADR-0011): the squat
    // before the lift is withdrawn, the two after it open the set.
    const frames = footLiftFrames({ squats: 1, lifts: 1, squatsAfter: 3 });
    const now = run(squat, frames);
    expect(now.seq).toEqual([
      'pending 1',
      'cancel 0',
      'pending 1',
      'pending 2',
      'done 1',
      'done 2',
      'done 3',
    ]);
  });
});

describe('real squats are counted as before', () => {
  it('front view, full depth', () => {
    const frames = footLiftFrames({ squats: 6, lifts: 0 });
    expect(run(before, frames).reps).toBe(6);
    const now = run(squat, frames);
    expect(now.reps).toBe(6);
    expect(now.traces.every((c) => !c.hipDropRefused)).toBe(true);
  });

  it('side view (no hip drop declared for the knee signal)', () => {
    const frames = squatFrames({ reps: 6 });
    const now = run(squat, frames);
    expect(now.reps).toBe(6);
    expect(run(before, frames).reps).toBe(6);
    for (const c of now.traces) {
      expect(c.key).toBe('side:0');
      expect(c.hipDropRatio).toBeNaN();
      expect(c.hipDropRefused).toBe(false);
    }
  });

  it.each([0.25, 0.3, 0.5])(
    'front view, shallow squats at %d of the depth',
    (depth) => {
      // 0.25: the hip height falls 0.14 of its rest value, just above the
      // signal's minimum amplitude (0.11).
      for (const noise of [0, 0.004]) {
        const frames = footLiftFrames({ squats: 5, lifts: 0, depth, noise });
        const was = run(before, frames);
        const now = run(squat, frames);
        expect(was.reps).toBe(5);
        expect(now.reps).toBe(5);
        expect(now.seq).toEqual(was.seq);
        for (const c of now.traces) {
          expect(c.hipDropRatio).toBeGreaterThan(2 * FRONT.hipDrop!.min - 0.01);
        }
      }
    }
  );

  it.each([0.4, 0.5, 0.6, 0.7])(
    'pulses at the bottom that come %d of the way back up are all counted',
    (back) => {
      // Three squats, then one that pulses five times before standing up:
      // nine descents. Below 0.65 of the way back the counter re-anchors.
      for (const noise of [0, 0.004]) {
        const frames = frontPulseFrames({ pulses: 5, back, noise });
        const was = run(before, frames);
        const now = run(squat, frames);
        expect(was.reps).toBe(9);
        expect(now.reps).toBe(9);
        expect(now.seq).toEqual(was.seq);
        expect(now.traces.some((c) => c.hipDropRefused)).toBe(false);
        // Each pulse lowers the hips by its share of the full depth.
        const full = now.traces[0]!.hipDropRatio;
        for (const c of now.traces.slice(4)) {
          expect(c.hipDropRatio).toBeGreaterThan(0.6 * back * full);
        }
      }
    }
  );

  it.each([0.6, 0.35])(
    'pulsing squats at %d of the depth count as without the check',
    (depth) => {
      for (const back of [0.4, 0.5, 0.6, 0.7]) {
        for (const noise of [0, 0.004]) {
          const frames = frontPulseFrames({ pulses: 5, back, depth, noise });
          const was = run(before, frames);
          const now = run(squat, frames);
          expect(now.seq).toEqual(was.seq);
          expect(now.traces.some((c) => c.hipDropRefused)).toBe(false);
        }
      }
    }
  );

  it('shallow squats, then foot lifts', () => {
    const frames = footLiftFrames({ squats: 5, depth: 0.25, lifts: 3 });
    expect(run(before, frames).reps).toBe(8);
    expect(run(squat, frames).reps).toBe(5);
  });

  it('is deterministic', () => {
    const frames = footLiftFrames({ squats: 3, lifts: 3, noise: 0.004 });
    expect(run(squat, frames).seq).toEqual(run(squat, frames).seq);
  });
});

describe('RepCounter: hip drop of a cycle', () => {
  const LEG = 0.4;
  const SIGNAL: CounterSignal = {
    measure: 'hipHeight',
    direction: 'decrease',
    scale: 'rest',
    minAmplitude: 0.11,
    rom: { start: 1, target: 0.5, minPct: 80 },
    hipDrop: { unit: 'leg', min: 0.05, reason: 'test: the hips go down' },
  };
  // Every unit has its own length, so reading the wrong one shows.
  const body = (leg: number) =>
    ({
      length: (unit: string) =>
        unit === 'leg' ? leg : unit === 'torso' ? leg / 4 : leg / 2,
      generation: 0,
    }) as unknown as BodyUnits;
  const DT = 1000 / 30;

  /** One cycle: the signal falls by `amp`, the hips by `drop` leg lengths. */
  type Step = { amp: number; drop: number; ms?: number; restMs?: number };

  function drive(
    steps: readonly Step[],
    o: {
      body?: BodyUnits | null;
      countAt?: 'peak';
      signal?: CounterSignal;
      hips?: boolean;
    } = {}
  ) {
    const traces: CycleTrace[] = [];
    const counter = new RepCounter({
      minRepMs: 400,
      countAt: o.countAt,
      onCycle: (c) => traces.push(c),
    });
    counter.setSignal(o.signal ?? SIGNAL, 'front:0');
    counter.setBody(o.body === undefined ? body(LEG) : o.body);
    const reps: Array<{ t: number; index: number }> = [];
    const pending: PendingChange[] = [];
    let t = 0;
    const feed = (k: number, s: Step) => {
      counter.setPosition({
        x: 0.3,
        torso: 0.25,
        ...(o.hips === false ? {} : { hipY: 0.45 + k * s.drop * LEG }),
        shoulderY: 0.2,
      });
      for (const r of counter.update(t, 0.41 * (1 - k * s.amp))) {
        reps.push({ t, index: r.index });
      }
      pending.push(...counter.drainPending());
      t += DT;
    };
    for (const s of steps) {
      const ms = s.ms ?? 1500;
      for (let x = 0; x < (s.restMs ?? 600); x += DT) feed(0, s);
      for (let x = 0; x <= ms; x += DT) {
        feed((1 - Math.cos((2 * Math.PI * x) / ms)) / 2, s);
      }
    }
    for (let x = 0; x < 600; x += DT) feed(0, steps.at(-1)!);
    return { reps, traces, pending, counter };
  }

  const SQUAT: Step = { amp: 0.4, drop: 0.4 };
  const LIFT: Step = { amp: 0.15, drop: 0, ms: 700 };
  /** As deep on the signal as a squat, the hips not moving at all. */
  const HIGH_LIFT: Step = { amp: 0.4, drop: 0 };

  it('traces the ratio in the declared unit', () => {
    const { traces } = drive([SQUAT, SQUAT]);
    for (const c of traces) {
      expect(c.hipDropRatio).toBeCloseTo(c.hipDrop / LEG, 9);
      expect(c.hipDropRatio).toBeGreaterThan(0.35);
      expect(c.hipDropRatio).toBeLessThanOrEqual(0.4);
    }
  });

  it('refuses cycles without a hip drop before the set opens', () => {
    const { reps, traces, pending } = drive([LIFT, LIFT, LIFT, LIFT, LIFT]);
    expect(reps).toEqual([]);
    expect(pending).toEqual([]);
    expect(traces.map((c) => c.hipDropRefused)).toEqual(Array(5).fill(true));
    // The same cycles without the declaration open a set.
    const plain: CounterSignal = { ...SIGNAL };
    delete plain.hipDrop;
    expect(
      drive([LIFT, LIFT, LIFT, LIFT, LIFT], { signal: plain }).reps.length
    ).toBeGreaterThan(0);
  });

  it('judges by the bound: just below is refused, just above counts', () => {
    const at = (drop: number) =>
      drive([
        { amp: 0.3, drop },
        { amp: 0.3, drop },
        { amp: 0.3, drop },
      ]);
    const below = at(0.045);
    expect(below.reps).toEqual([]);
    expect(below.traces.every((c) => c.hipDropRefused)).toBe(true);
    const above = at(0.07);
    expect(above.reps.map((r) => r.index)).toEqual([1, 2, 3]);
    for (const c of above.traces) {
      expect(c.hipDropRatio).toBeGreaterThanOrEqual(0.05);
    }
  });

  it('inside a set: not counted, and the reference amplitude is not fed', () => {
    // Two lifts: were they fed, the last three amplitudes would be one
    // squat and two lifts, and their median a lift's.
    const steps = [SQUAT, SQUAT, SQUAT, LIFT, LIFT];
    const { reps, counter, traces } = drive(steps);
    expect(reps.map((r) => r.index)).toEqual([1, 2, 3]);
    expect(counter.active).toBe(true);
    expect(traces.slice(3).map((c) => c.hipDropRefused)).toEqual([true, true]);
    expect(traces.slice(3).every((c) => c.setOpen)).toBe(true);
    expect(counter.referenceAmplitude).toBeCloseTo(0.4, 2);
    // Without the declaration the same lifts are reps and pull it down.
    const plain: CounterSignal = { ...SIGNAL };
    delete plain.hipDrop;
    const fed = drive(steps, { signal: plain });
    expect(fed.reps).toHaveLength(5);
    expect(fed.counter.referenceAmplitude).toBeLessThan(0.2);
    const after = drive([SQUAT, SQUAT, SQUAT, LIFT, LIFT, SQUAT]);
    expect(after.reps.map((r) => r.index)).toEqual([1, 2, 3, 4]);
  });

  it('measures in the declared unit, not in another', () => {
    // 0.03 leg lengths is 0.12 torso lengths of this body.
    const shallow = { amp: 0.3, drop: 0.03 };
    const steps = [shallow, shallow, shallow];
    const inLegs = drive(steps);
    expect(inLegs.reps).toEqual([]);
    for (const c of inLegs.traces) {
      expect(c.hipDropRatio).toBeCloseTo(c.hipDrop / LEG, 9);
      expect(c.hipDropRatio).toBeLessThan(0.05);
    }
    const inTorsos = drive(steps, {
      signal: {
        ...SIGNAL,
        hipDrop: { ...SIGNAL.hipDrop!, unit: 'torso' },
      },
    });
    expect(inTorsos.reps.map((r) => r.index)).toEqual([1, 2, 3]);
    for (const c of inTorsos.traces) {
      expect(c.hipDropRatio).toBeCloseTo(c.hipDrop / (LEG / 4), 9);
    }
  });

  it('inside a set: a refused cycle does not move the end of the last rep', () => {
    const a = drive([SQUAT, SQUAT, SQUAT]);
    const b = drive([SQUAT, SQUAT, SQUAT, LIFT]);
    expect(b.counter.lastCycleEnd).toBe(a.counter.lastCycleEnd);
  });

  it('passes when the unit or the hips are not known (as the start pose)', () => {
    const lifts = [LIFT, LIFT, LIFT, LIFT];
    for (const o of [
      { body: null },
      { body: body(Number.NaN) },
      { hips: false },
    ]) {
      const { reps, traces } = drive(lifts, o);
      expect(reps.length).toBeGreaterThan(0);
      expect(traces.every((c) => Number.isNaN(c.hipDropRatio))).toBe(true);
      expect(traces.some((c) => c.hipDropRefused)).toBe(false);
    }
  });

  it('countAt peak: no early count for a cycle whose hips have not dropped', () => {
    // The lift goes as deep on the signal as the squats, so it reaches the
    // share of the reference amplitude at which a rep is counted early.
    const steps = [SQUAT, SQUAT, SQUAT, HIGH_LIFT, SQUAT];
    const { reps, traces } = drive(steps, { countAt: 'peak' });
    expect(reps.map((r) => r.index)).toEqual([1, 2, 3, 4]);
    expect(traces.filter((c) => c.hipDropRefused)).toHaveLength(1);
    const lift = traces.find((c) => c.hipDropRefused)!;
    // Nothing is counted while the lift lasts.
    expect(reps.filter((r) => r.t >= lift.startT && r.t <= lift.endT)).toEqual(
      []
    );
    // Without the declaration the lift is counted, at its peak.
    const plain: CounterSignal = { ...SIGNAL };
    delete plain.hipDrop;
    const off = drive(steps, { signal: plain, countAt: 'peak' });
    expect(off.reps.map((r) => r.index)).toEqual([1, 2, 3, 4, 5]);
    expect(off.reps[3]!.t).toBeGreaterThan(lift.startT);
    expect(off.reps[3]!.t).toBeLessThan(lift.endT);
    // Real squats in the set are still counted at their peaks: earlier
    // than when counting at the end of the cycle.
    const atEnd = drive(steps);
    expect(atEnd.reps.map((r) => r.index)).toEqual([1, 2, 3, 4]);
    expect(reps[3]!.t).toBeLessThan(atEnd.reps[3]!.t);
    expect(reps[2]!.t).toBe(off.reps[2]!.t);
  });

  it('a re-anchored cycle measures its hips from the turning point', () => {
    // After three squats: down, half-way up, down again, all the way up.
    // The second descent starts at the turning point; the frame that finds
    // it is already half a rep further down.
    const values: Array<[number, number]> = [];
    const ease = (x: number) => (1 - Math.cos(Math.PI * x)) / 2;
    const leg = (from: number, to: number, ms = 800) => {
      for (let x = DT; x <= ms; x += DT) {
        values.push([from + (to - from) * ease(x / ms), 0]);
      }
    };
    for (let x = 0; x < 600; x += DT) values.push([0, 0]);
    for (let i = 0; i < 3; i++) {
      leg(0, 1);
      leg(1, 0);
      for (let x = 0; x < 600; x += DT) values.push([0, 0]);
    }
    leg(0, 1);
    leg(1, 0.5);
    leg(0.5, 1);
    leg(1, 0);
    for (let x = 0; x < 600; x += DT) values.push([0, 0]);
    const count = (signal: CounterSignal) => {
      const traces: CycleTrace[] = [];
      const counter = new RepCounter({
        minRepMs: 400,
        onCycle: (c) => traces.push(c),
      });
      counter.setSignal(signal, 'front:0');
      counter.setBody(body(LEG));
      let n = 0;
      values.forEach(([k], i) => {
        // The hips do all of it: 0.4 leg lengths at the bottom.
        counter.setPosition({
          x: 0.3,
          torso: 0.25,
          hipY: 0.45 + k * 0.4 * LEG,
          shoulderY: 0.2 + k * 0.4 * LEG,
        });
        n += counter.update(i * DT, 0.41 * (1 - k * 0.4)).length;
      });
      return { n, traces };
    };
    const plain: CounterSignal = { ...SIGNAL };
    delete plain.hipDrop;
    const off = count(plain);
    const on = count(SIGNAL);
    expect(off.n).toBe(5);
    expect(on.n).toBe(5);
    expect(on.traces.some((c) => c.hipDropRefused)).toBe(false);
    // The second descent: half the depth, 0.2 leg lengths (it read 0.02
    // from the frame that found the turning point).
    const second = on.traces.at(-1)!;
    expect(second.hipDropRatio).toBeGreaterThan(0.17);
    expect(second.hipDropRatio).toBeLessThanOrEqual(0.2 + 1e-9);
    // The shoulders follow the same reference.
    expect(second.shoulderDrop).toBeCloseTo(second.hipDrop, 9);
  });
});

describe('pose sources and the hip drop', () => {
  it('every source of the app measures it', () => {
    for (const source of ['mediapipe', 'mlkit', 'apple-vision'] as const) {
      const s = sourceSupport(squat, source);
      expect(s.droppedSignals).toEqual([]);
      expect(s.def?.counter?.signals.front?.[0]?.hipDrop?.min).toBe(0.05);
    }
  });

  it('a source without the unit joints drops the signal', () => {
    const joints = SOURCE_JOINTS['apple-vision'] as Set<number>;
    const knees = [JOINT_INDEX.left_knee!, JOINT_INDEX.right_knee!];
    // A front-only copy with no start posture: only the hip drop needs legs.
    const def = structuredClone(squat);
    delete def.counter!.signals.front![0]!.start;
    knees.forEach((k) => joints.delete(k));
    try {
      const s = sourceSupport(def, 'apple-vision');
      expect(s.droppedSignals).toContain('front:hipHeight (hipDrop leg)');
    } finally {
      knees.forEach((k) => joints.add(k));
    }
  });
});
