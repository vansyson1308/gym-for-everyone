import { describe, expect, it } from '@jest/globals';
import { RepCounter } from '../counter';
import { ExerciseEngine, type EngineEvent } from '../engine';
import type { CounterSignal, ExerciseDef } from '../exercise';
import { despike, isSpike, SPIKE_FRACTION } from '../spike';
import { lerp, renderSequence, repProfile, type BodyPoints } from '../synth';
import { squatBody, squatDef } from './helpers';

describe('isSpike / despike (ADR-0022)', () => {
  it('replaces a sample that leaves both neighbours the same way', () => {
    expect(isSpike(75, 180, 143, 12)).toBe(true);
    // The median of the three: the nearer neighbour.
    expect(despike(75, 180, 143, 12)).toBe(143);
    expect(despike(160, 100, 158, 12)).toBe(158);
  });

  it('keeps monotonic steps, small deviations and deviations at the limit', () => {
    expect(despike(100, 140, 180, 12)).toBe(140);
    expect(despike(180, 140, 100, 12)).toBe(140);
    expect(despike(158, 165, 159, 12)).toBe(165);
    // One neighbour within the limit: not a spike.
    expect(despike(100, 140, 130, 12)).toBe(140);
    // Exactly the limit is kept.
    expect(despike(100, 112, 100, 12)).toBe(112);
  });

  it('does nothing without a usable limit or value', () => {
    expect(despike(75, 180, 143, Number.NaN)).toBe(180);
    expect(despike(75, 180, 143, Infinity)).toBe(180);
    expect(despike(Number.NaN, 180, 143, 12)).toBe(180);
    expect(despike(75, 180, Number.NaN, 12)).toBe(180);
  });

  it('never changes a smooth rep of the minimum amplitude spanning 4 frames', () => {
    const min = 24;
    const limit = SPIKE_FRACTION * min;
    // Period T = 4 frame intervals, every sampling phase.
    for (let phase = 0; phase < 1; phase += 0.05) {
      const at = (i: number) =>
        175 - (min / 2) * (1 - Math.cos((2 * Math.PI * (i + phase)) / 4));
      for (let i = 1; i < 12; i++) {
        expect(despike(at(i - 1), at(i), at(i + 1), limit)).toBe(at(i));
      }
    }
  });
});

describe('RepCounter.spikeLimit', () => {
  const knee: CounterSignal = {
    measure: 'knee',
    direction: 'decrease',
    minAmplitude: 24,
    rom: { start: 175, target: 90, minPct: 80 },
  };
  const height: CounterSignal = {
    measure: 'hipHeight',
    direction: 'decrease',
    scale: 'rest',
    minAmplitude: 0.1,
  };

  it('is unknown before a signal', () => {
    expect(new RepCounter({ minRepMs: 400 }).spikeLimit()).toBeNaN();
  });

  it('is half the minimum amplitude, in the signal units', () => {
    const c = new RepCounter({ minRepMs: 400 });
    c.setSignal(knee, 'side:0');
    expect(c.spikeLimit()).toBeCloseTo(12, 9);
  });

  it('scales with the rest value for relative signals', () => {
    const c = new RepCounter({ minRepMs: 400 });
    c.setSignal(height, 'front:0');
    expect(c.spikeLimit()).toBeNaN();
    c.update(0, 0.4);
    expect(c.spikeLimit()).toBeCloseTo(0.5 * 0.1 * 0.4, 9);
  });
});

/** Side-view squat with the counter of the shipped content (knee, 24°). */
function squatCounterDef(): ExerciseDef {
  return {
    ...squatDef(),
    counter: {
      signals: {
        side: [
          {
            measure: 'knee',
            direction: 'decrease',
            minAmplitude: 24,
            rom: { start: 175, target: 90, minPct: 80 },
          },
        ],
      },
    },
    tempo: { minRepMs: 400 },
  };
}

const REPS = 6;
const REP_MS = 2000;
const REST_MS = 600;
const LEAD_MS = 1500;

/** Bottom of rep 3 with the ankle thrown along the thigh: knee reads 180°. */
function ankleJump(): BodyPoints {
  const b = squatBody(85, 35);
  const k = b.LEFT_KNEE!;
  const h = b.LEFT_HIP!;
  const a = b.LEFT_ANKLE!;
  const shin = Math.hypot(a.x - k.x, a.y - k.y);
  const thigh = Math.hypot(k.x - h.x, k.y - h.y);
  return {
    ...b,
    LEFT_ANKLE: {
      x: k.x + ((k.x - h.x) / thigh) * shin,
      y: k.y + ((k.y - h.y) / thigh) * shin,
    },
  };
}

function squats(fps: number, spike: boolean) {
  const step = 1000 / fps;
  const bottom = LEAD_MS + 2 * (REP_MS + REST_MS) + REP_MS / 2;
  return renderSequence(
    (t) => {
      if (spike && Math.abs(t - bottom) < step / 2) return ankleJump();
      const k = repProfile(t, REPS, REP_MS, REST_MS, LEAD_MS);
      return squatBody(lerp(178, 85, k), lerp(5, 35, k));
    },
    LEAD_MS + REPS * (REP_MS + REST_MS) + 1500,
    { mirrorFarSide: 0.5 },
    { fps, noise: 0.002, seed: 7 }
  );
}

function count(fps: number, spike: boolean): number {
  const engine = new ExerciseEngine(squatCounterDef());
  const events: EngineEvent[] = [];
  for (const f of squats(fps, spike)) events.push(...engine.process(f));
  expect(engine.snapshot().reps.total).toBe(
    events.filter((e) => e.type === 'REP_DONE').length
  );
  return engine.snapshot().reps.total;
}

describe('engine: one-frame spike of the counting signal (ADR-0022)', () => {
  it('does not split a rep at 10 fps (7 without the filter)', () => {
    expect(count(10, true)).toBe(REPS);
  });

  it('counts the same clean set at 10, 15 and 30 fps', () => {
    for (const fps of [10, 15, 30]) expect(count(fps, false)).toBe(REPS);
  });

  it('counts the spiked set at 15 and 30 fps', () => {
    for (const fps of [15, 30]) expect(count(fps, true)).toBe(REPS);
  });

  it('feeds the held frame when the person is lost (last rep kept)', () => {
    const fs = squats(10, false);
    const reps = (e: EngineEvent[]) =>
      e.filter((x) => x.type === 'REP_DONE').length;
    // The frame that completes the last rep: its REP_DONE comes one frame
    // later, with the next frame.
    const full = new ExerciseEngine(squatCounterDef());
    let shown = -1;
    fs.forEach((f, i) => {
      if (reps(full.process(f)) > 0) shown = i;
    });
    const cut = fs.slice(0, shown);
    // Same frames up to the one completing the last rep, then no person.
    const engine = new ExerciseEngine(squatCounterDef());
    let total = 0;
    for (const f of cut) total += reps(engine.process(f));
    expect(total).toBe(REPS - 1);
    total += reps(engine.process(null, cut[cut.length - 1]!.t + 100));
    expect(total).toBe(REPS);
    expect(engine.snapshot().reps.total).toBe(REPS);
  });
});
