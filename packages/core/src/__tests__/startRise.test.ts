/**
 * ADR-0021: a set opens only from the start pose of the posture family. For
 * the standing family the trunk must rise, at the top of a held cycle, at
 * least POSTURE_V2.standingStartMinRise torso lengths over the hips: a
 * person bent over at the hips whose knees flex is not doing squats.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { RepCounter, type CycleTrace, type PendingChange } from '../counter';
import { ExerciseEngine, type EngineEvent } from '../engine';
import type { CounterSignal, ExerciseDef } from '../exercise';
import type { PoseFrame } from '../pose';
import { POSTURE_V2, startMinRise, trunkRise } from '../posture';
import {
  frontBody,
  lerp,
  renderSequence,
  repProfile,
  SEGMENTS,
  sideBody,
  toLandmarks,
} from '../synth';
import { squatBody, squatFrames } from './helpers';

const ROOT = path.resolve(__dirname, '../../../..');
const squat: ExerciseDef = JSON.parse(
  readFileSync(path.join(ROOT, 'content/exercises/squat.json'), 'utf8')
);
const BOUND = POSTURE_V2.standingStartMinRise;

describe('trunkRise and the start pose of a family', () => {
  const standing = (torso: number, scale = 1) =>
    toLandmarks(
      sideBody({
        ankle: { x: 0.28, y: 0.85 },
        facing: 1,
        shin: 0,
        thigh: 0,
        torso,
        scale,
      }),
      { mirrorFarSide: 0.5 }
    );

  it('is the torso length when upright and shrinks with the lean', () => {
    expect(trunkRise(standing(0), 0.3, 9 / 16)).toBeCloseTo(SEGMENTS.torso, 3);
    expect(trunkRise(standing(60), 0.3, 9 / 16) / SEGMENTS.torso).toBeCloseTo(
      0.5,
      2
    );
    // Shoulders below the hips: negative, never a start pose.
    expect(trunkRise(standing(120), 0.3, 9 / 16)).toBeLessThan(0);
  });

  it('scales with the person, so the ratio to the torso does not', () => {
    const near = trunkRise(standing(30, 1.4), 0.3, 9 / 16);
    const far = trunkRise(standing(30, 0.6), 0.3, 9 / 16);
    expect(near / (1.4 * SEGMENTS.torso)).toBeCloseTo(
      far / (0.6 * SEGMENTS.torso),
      3
    );
  });

  it('is unknown when the shoulders or the hips are not seen', () => {
    const lm = standing(0).map((p, i) =>
      i === 11 || i === 12 ? { ...p, v: 0.1 } : p
    );
    expect(trunkRise(lm, 0.3, 9 / 16)).toBeNaN();
  });

  it('only the standing family declares a start pose so far', () => {
    expect(startMinRise('standingUpright')).toBe(BOUND);
    for (const f of ['horizontalProne', 'supine', 'seated', 'none'] as const) {
      expect(startMinRise(f)).toBeNull();
    }
    // The bound sits between bent over and upright.
    expect(BOUND).toBeGreaterThan(0.5);
    expect(BOUND).toBeLessThan(0.7);
  });
});

const KNEE: CounterSignal = {
  measure: 'knee',
  direction: 'decrease',
  minAmplitude: 45,
  rom: { start: 175, target: 90, minPct: 80 },
};
const DT = 1000 / 30;

type Step = { v: number; rise: number };

/** `ms` at the top with `rise`, then one rep (700 ms down, 700 ms up). */
function repFrom(rise: number, ms = 300, riseInRep = 0.4): Step[] {
  const out: Step[] = [];
  for (let i = 0; i < Math.round(ms / DT); i++) out.push({ v: 175, rise });
  const n = Math.round(700 / DT);
  for (let i = 1; i <= n; i++) {
    out.push({ v: lerp(175, 90, i / n), rise: riseInRep });
  }
  for (let i = 1; i <= n; i++) {
    out.push({ v: lerp(90, 175, i / n), rise: riseInRep });
  }
  return out;
}

/** `bound`: null = the family declares no start pose. */
function feed(steps: Step[], bound: number | null = BOUND) {
  const traces: CycleTrace[] = [];
  const counter = new RepCounter({
    minRepMs: 400,
    startMinRise: bound ?? undefined,
    evidence: { clarityUnknown: 1, weights: [1, 1, 1, 1] },
    onCycle: (c) => traces.push(c),
  });
  counter.setSignal(KNEE, 'side:0');
  let reps = 0;
  const changes: PendingChange['kind'][] = [];
  steps.forEach((s, i) => {
    counter.setTrunkRise(s.rise);
    reps += counter.update(i * DT, s.v).length;
    changes.push(...counter.drainPending().map((c) => c.kind));
  });
  return { reps, changes, traces, counter };
}

describe('RepCounter: the top of a held cycle shows the start pose', () => {
  const still = (rise: number, ms: number): Step[] =>
    Array.from({ length: Math.round(ms / DT) }, () => ({ v: 175, rise }));

  it('opens a set from upright tops, as without the check', () => {
    const steps = [...repFrom(1, 1000), ...repFrom(1), ...repFrom(1)];
    const on = feed(steps);
    expect(on.reps).toBe(3);
    expect(on.traces.map((c) => c.topRise)).toEqual([1, 1, 1]);
    expect(feed(steps, null).reps).toBe(3);
  });

  it('never holds a cycle whose top stayed bent over', () => {
    const steps = [...repFrom(0.4, 1000), ...repFrom(0.4), ...repFrom(0.4)];
    const on = feed(steps);
    expect(on.reps).toBe(0);
    // Not held: nothing was shown, so nothing is taken back.
    expect(on.changes).toEqual([]);
    expect(on.traces.every((c) => c.startRefused)).toBe(true);
    // The same movement opens a set when no start pose is declared.
    expect(feed(steps, null).reps).toBe(3);
  });

  it('takes the most upright frame of the rest, not the last one', () => {
    // Upright for a moment, then the trunk leans before the knees bend
    // (a hip hinge leads many squats).
    const top = [...still(1, 200), ...still(0.45, 300)];
    const steps = [...top, ...repFrom(0.45, 0), ...top, ...repFrom(0.45, 0)];
    const on = feed([...still(1, 600), ...steps, ...top, ...repFrom(0.45, 0)]);
    expect(on.reps).toBe(3);
    expect(on.changes).not.toContain('cancel');
  });

  it('holds the first cycle, then drops it when the next top is bent', () => {
    const steps = [...repFrom(1, 1000), ...repFrom(0.4), ...repFrom(0.4)];
    const on = feed(steps);
    expect(on.reps).toBe(0);
    expect(on.changes).toEqual(['pending', 'cancel']);
    expect(on.counter.heldCount).toBe(0);
  });

  it('does not check reps once the set is open', () => {
    const steps = [
      ...repFrom(1, 1000),
      ...repFrom(1),
      ...repFrom(1),
      ...repFrom(0.4),
      ...repFrom(0.4),
    ];
    const on = feed(steps);
    expect(on.reps).toBe(5);
    expect(on.traces.slice(3).every((c) => c.setOpen)).toBe(true);
  });

  it('passes a top that could not be measured', () => {
    const nan = Number.NaN;
    const steps = [
      ...repFrom(nan, 1000, nan),
      ...repFrom(nan, 300, nan),
      ...repFrom(nan, 300, nan),
    ];
    const on = feed(steps);
    expect(on.reps).toBe(3);
    expect(on.traces[0]!.topRise).toBeNaN();
  });

  it('a rest reaches back no further than a pause of a chain may last', () => {
    // Upright, then bent over with straight knees for 2.5 s (longer than
    // the 2 s pair gap) before the knees move: the upright stance is not
    // the top of this cycle.
    const late = feed([...still(1, 1000), ...repFrom(0.4, 2500)]);
    expect(late.traces[0]!.topRise).toBeCloseTo(0.4, 6);
    expect(late.changes).toEqual([]);
    // Bent for 1 s only: the upright stance still belongs to the rest.
    const soon = feed([...still(1, 1000), ...repFrom(0.4, 1000)]);
    expect(soon.traces[0]!.topRise).toBe(1);
    expect(soon.changes).toEqual(['pending']);
  });

  it('starts a new rest when a cycle ends or the posture is lost', () => {
    const { counter, traces } = feed([...repFrom(1, 1000), ...repFrom(0.4)]);
    // The second cycle's rest began when the first ended: the upright
    // stance before the first rep is not carried over.
    expect(traces.map((c) => c.topRise)).toEqual([1, 0.4]);
    counter.abandon();
    counter.setTrunkRise(0.4);
    repFrom(0.4, 600).forEach((s, i) => {
      counter.setTrunkRise(s.rise);
      counter.update(60_000 + i * DT, s.v);
    });
    expect(traces.at(-1)!.topRise).toBeCloseTo(0.4, 6);
  });
});

function runEngine(frames: PoseFrame[], bound?: number | null) {
  const traces: CycleTrace[] = [];
  const engine = new ExerciseEngine(squat, {
    startMinRise: bound,
    uprightRise: bound === null ? null : undefined,
    onCycle: (c) => traces.push(c),
  });
  const events: EngineEvent[] = [];
  for (const f of frames) events.push(...engine.process(f));
  const seq = events.flatMap((e) =>
    e.type === 'REP_DONE'
      ? [`done ${e.rep.index}`]
      : e.type === 'REP_PENDING'
        ? [`pending ${e.shown}`]
        : e.type === 'REP_CANCELLED'
          ? [`cancel ${e.shown}`]
          : []
  );
  return { reps: engine.summary().reps.total, seq, traces, events };
}

const render = (
  pose: (t: number) => ReturnType<typeof squatBody>,
  ms: number
) =>
  renderSequence(
    pose,
    ms,
    { mirrorFarSide: 0.5 },
    { fps: 30, noise: 0.002, seed: 3 }
  );

describe('ExerciseEngine: squat sets open from an upright stance (ADR-0021)', () => {
  /**
   * Stands upright for 3 s, bends over at the hips to `lean` (inside the
   * posture gate's 60°) and stays there while the knees flex six times.
   */
  const bentOver = (lean: number) =>
    render(
      (t) => {
        if (t < 3000) return squatBody(178, 3);
        const k = Math.min(1, (t - 3000) / 1000);
        const knee = lerp(178, 135, repProfile(t, 6, 1800, 400, 4500));
        return squatBody(knee, lerp(3, lean, k));
      },
      4500 + 6 * 2200 + 1500
    );

  it('does not count knee flexing by a person bent over at the hips', () => {
    const frames = bentOver(58);
    // Without a start pose the six knee cycles open a set.
    expect(runEngine(frames, null).reps).toBe(6);
    const on = runEngine(frames);
    expect(on.reps).toBe(0);
    // The first cycle left an upright stance and is shown, then taken back
    // when the next top is still bent over.
    expect(on.seq).toEqual(['pending 1', 'cancel 0']);
    expect(on.events.some((e) => e.type === 'POSTURE_LOST')).toBe(false);
    for (const c of on.traces.slice(1)) {
      expect(c.topRise).toBeLessThan(BOUND);
      expect(c.startRefused).toBe(true);
    }
  });

  it('counts squats whose trunk leans before the knees bend, from rep 1', () => {
    const frames = render(
      (t) => {
        const k = repProfile(t, 6, 2000, 500, 1500);
        const lead = repProfile(t + 250, 6, 2000, 500, 1500);
        return squatBody(lerp(178, 85, k), lerp(4, 55, Math.max(k, lead)));
      },
      1500 + 6 * 2500 + 1500
    );
    const on = runEngine(frames);
    expect(on.reps).toBe(6);
    expect(on.seq.filter((s) => s.startsWith('cancel'))).toEqual([]);
    expect(on.seq).toEqual(runEngine(frames, null).seq);
  });

  it('keeps counting when the tops stay bent after the set opened', () => {
    const frames = render(
      (t) => {
        const k = repProfile(t, 8, 2000, 500, 1500);
        const rep = Math.floor((t - 1500) / 2500);
        return squatBody(lerp(178, 85, k), lerp(rep >= 3 ? 58 : 5, 58, k));
      },
      1500 + 8 * 2500 + 1500
    );
    const on = runEngine(frames);
    expect(on.reps).toBe(8);
    expect(on.traces.slice(4).every((c) => c.topRise < BOUND)).toBe(true);
  });

  it('plain squats give the same events with and without the check', () => {
    for (const noise of [0, 0.004]) {
      const frames = squatFrames({ reps: 6, noise });
      const on = runEngine(frames);
      expect(on.reps).toBe(6);
      expect(on.seq).toEqual(runEngine(frames, null).seq);
    }
  });

  it('counts from rep 1 after the person walked back from the phone', () => {
    // Joints that leave the image are not seen; the person shrinks to the
    // final size over 2 s, waits 1 s and squats.
    const scaled = (f: PoseFrame, k: number): PoseFrame => ({
      ...f,
      lm: f.lm.map((p) => {
        const x = 0.5 + (p.x - 0.5) * k;
        const y = 0.92 + (p.y - 0.92) * k;
        const out = x < 0 || x > 1 || y < 0 || y > 1;
        return { ...p, x, y, v: out ? 0.05 : p.v };
      }),
    });
    for (const near of [1.5, 2.5]) {
      const frames = squatFrames({ reps: 8, leadMs: 3000 }).map((f) =>
        scaled(f, f.t >= 2000 ? 1 : lerp(near, 1, f.t / 2000))
      );
      const on = runEngine(frames);
      expect(on.reps).toBe(8);
      expect(on.seq).toEqual(runEngine(frames, null).seq);
    }
  });

  /**
   * ADR-0011 addendum R15-A8: close to the phone (×1.3) for 4 s, then a
   * step back to ×0.65 and squats at once. The whole body stays in the
   * image at both sizes.
   */
  const stepBack = (frames: PoseFrame[], at: number): PoseFrame[] =>
    frames.map((f) => {
      const k = f.t < at ? 1.3 : 0.65;
      return {
        ...f,
        lm: f.lm.map((p) => {
          const x = 0.5 + (p.x - 0.5) * k;
          const y = 0.5 + (p.y - 0.5) * k;
          const out = x < 0 || x > 1 || y < 0 || y > 1;
          return { ...p, x, y, v: out ? 0.05 : p.v };
        }),
      };
    });
  /** First number on screen (provisional or counted). */
  const firstShown = (events: EngineEvent[]) =>
    events.find((e) => e.type === 'REP_PENDING' || e.type === 'REP_DONE')!.t;
  const REP1_END = 4000 + 2000;

  it('counts from rep 1 after a step back from close to the phone (A8)', () => {
    for (const seed of [3, 5]) {
      const frames = stepBack(
        squatFrames({ reps: 6, leadMs: 4000, noise: 0.002, seed }),
        4000
      );
      const on = runEngine(frames);
      expect(on.reps).toBe(6);
      expect(on.seq.filter((s) => s.startsWith('cancel'))).toEqual([]);
      expect(firstShown(on.events)).toBeLessThanOrEqual(REP1_END + 500);
      // The body units started again once, at the step.
      expect(on.seq).toEqual(runEngine(frames, null).seq);
    }
  });

  it('counts every front-view squat after the same step back (A8)', () => {
    const frontSquat = (k: number) => {
      const thighDrop = SEGMENTS.thigh * (1 - k);
      const shinDrop = SEGMENTS.shin * lerp(1, 0.9, k);
      return frontBody({
        hip: { x: 0.28, y: 0.85 - thighDrop - shinDrop },
        thighDrop,
        shinDrop,
        kneeSpread: lerp(0.06, 0.09, k),
      });
    };
    const frames = stepBack(
      render((t) => frontSquat(repProfile(t, 6, 2000, 600, 4000)), 21_000),
      4000
    );
    const on = runEngine(frames);
    expect(on.reps).toBe(6);
    expect(on.seq.filter((s) => s.startsWith('cancel'))).toEqual([]);
    // The hip-height signal itself steps down at the step back: the counter
    // takes the step as the start of rep 1 and ends that cycle once the new
    // rest settles, about 1 s after rep 1 (not the body units; ADR-0011
    // addendum R15-A8, "Kết quả").
    expect(firstShown(on.events)).toBeLessThanOrEqual(REP1_END + 1500);
  });

  it('is deterministic', () => {
    const frames = bentOver(58);
    expect(runEngine(frames).seq).toEqual(runEngine(frames).seq);
  });
});
