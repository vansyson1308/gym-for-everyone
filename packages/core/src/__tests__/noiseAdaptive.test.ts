/**
 * R09 (QC-R08 "Bổ sung" mục 4): in-session noise floor, the effective
 * minimum amplitude, timer-mode signal, re-anchor and first-pair rules, the
 * late-decision replays, and counting at 7.5–30 fps with jitter and noise.
 */
import { describe, expect, it } from '@jest/globals';
import {
  NOISE_K,
  NOISE_MIN_SAMPLES,
  NOISE_ROM_LIMIT,
  NoiseFloor,
  RepCounter,
} from '../index';
import { ExerciseEngine } from '../engine';
import type { CounterSignal } from '../exercise';
import { OneEuroFilter } from '../smoothing';
import { seededNormal } from '../synth';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { ExerciseDef } from '../exercise';
import { squatFrames } from './helpers';

const SQUAT = JSON.parse(
  readFileSync(
    path.resolve(__dirname, '../../../../content/exercises/squat.json'),
    'utf8'
  )
) as ExerciseDef;

const KNEE: CounterSignal = {
  measure: 'knee',
  direction: 'decrease',
  minAmplitude: 22,
  rom: { start: 175, target: 90, minPct: 80 },
};
const LIFT: CounterSignal = {
  measure: 'shoulderLift',
  direction: 'decrease',
  scale: 'rest',
  minAmplitude: 0.11,
  rom: { start: 1, target: 0.5, minPct: 80 },
};

/** Samples of `f(t)` every `stepMs` (± `jitter` of a step) for `ms`. */
function sample(
  f: (t: number) => number,
  ms: number,
  stepMs: number,
  jitter = 0,
  seed = 3
): Array<{ t: number; v: number }> {
  const rand = seededNormal(seed);
  const out: Array<{ t: number; v: number }> = [];
  for (let i = 0; i * stepMs <= ms; i++) {
    const t = Math.round(i * stepMs + jitter * stepMs * Math.tanh(rand()));
    out.push({ t, v: f(t) });
  }
  return out;
}

describe('NoiseFloor', () => {
  it('estimates the deviation of white noise and ignores slow drift', () => {
    const rand = seededNormal(11);
    const f = new NoiseFloor(false);
    for (let i = 0; i < 300; i++) {
      // 2 units of white noise on a slow drift of 20 units over 10 s.
      f.add(i * 33.3, 170 + (20 * i) / 300 + 2 * rand());
    }
    expect(f.ready).toBe(true);
    expect(f.sigma).toBeGreaterThan(1.6);
    expect(f.sigma).toBeLessThan(2.4);
  });

  it('is not ready before enough samples over enough time', () => {
    const f = new NoiseFloor(false);
    for (let i = 0; i < NOISE_MIN_SAMPLES + 1; i++) f.add(i * 33, 1);
    // 9 samples over 297 ms: fewer than the 500 ms needed.
    expect(f.ready).toBe(false);
    expect(Number.isNaN(f.sigma)).toBe(true);
    for (let i = NOISE_MIN_SAMPLES + 1; i < 20; i++) f.add(i * 33, 1);
    expect(f.ready).toBe(true);
    expect(f.sigma).toBe(0);
  });

  it('is in fractions of the rest value for `scale: rest` signals', () => {
    const rand = seededNormal(5);
    const f = new NoiseFloor(true);
    for (let i = 0; i < 200; i++) f.add(i * 33, 0.5 + 0.005 * rand());
    expect(f.sigma).toBeGreaterThan(0.008);
    expect(f.sigma).toBeLessThan(0.012);
  });

  it('does not join two stretches across a break', () => {
    const f = new NoiseFloor(false);
    for (let i = 0; i < 20; i++) f.add(i * 33, 10);
    f.break();
    // A jump of 50 between the stretches is not a residual.
    for (let i = 20; i < 40; i++) f.add(i * 33, 60);
    expect(f.sigma).toBe(0);
  });

  it('uses frame times, so uneven spacing is fine', () => {
    const f = new NoiseFloor(false);
    // A straight line sampled at uneven times has no residual.
    for (const t of [0, 30, 100, 120, 200, 260, 330, 400, 480, 520, 600]) {
      f.add(t, 3 * t);
    }
    expect(f.sigma).toBe(0);
  });
});

describe('RepCounter: noise threshold', () => {
  function counterWithNoise(sig: CounterSignal, sd: number, seed = 2) {
    const c = new RepCounter({ minRepMs: 400 });
    c.setSignal(sig, 'side:0');
    c.setSettled(true);
    const rand = seededNormal(seed);
    const rest = sig.scale === 'rest' ? 0.5 : 175;
    let t = 0;
    for (; t < 2000; t += 33) c.update(t, rest + sd * rand());
    return { c, t, rand, rest };
  }

  it('keeps the content value when the start posture is quiet', () => {
    const { c } = counterWithNoise(KNEE, 0.1);
    expect(c.noise!.minAmplitude).toBe(22);
    expect(c.noise!.tooNoisy).toBe(false);
  });

  it('raises the minimum to k × σ on a noisy signal', () => {
    const { c } = counterWithNoise(KNEE, 0.8);
    const n = c.noise!;
    expect(n.sigma).toBeGreaterThan(0.6);
    expect(n.minAmplitude).toBeCloseTo(NOISE_K * n.sigma, 6);
    expect(n.minAmplitude).toBeGreaterThan(22);
  });

  it('caps it at half the ROM span and says the signal is too noisy', () => {
    const { c } = counterWithNoise(KNEE, 3);
    const n = c.noise!;
    expect(n.limit).toBe(NOISE_ROM_LIMIT * 85);
    expect(n.minAmplitude).toBe(n.limit);
    expect(n.tooNoisy).toBe(true);
  });

  it('blocks slow noisy swings that the content value would count', () => {
    // σ 0.6% of rest; swings of 18% every 3.6 s (the neg-mmfit-w16-rest1
    // pattern under σ 0.004 noise, R09 diagnosis).
    const run = (settled: boolean) => {
      const c = new RepCounter({ minRepMs: 400 });
      c.setSignal(LIFT, 'side:0');
      const rand = seededNormal(4);
      let n = 0;
      for (let t = 0; t < 30000; t += 33) {
        c.setSettled(settled);
        const swing =
          t < 3000 ? 0 : 0.09 * (1 - Math.cos((2 * Math.PI * t) / 3600));
        n += c.update(t, 0.5 * (1 - swing) + 0.003 * rand()).length;
      }
      return n;
    };
    expect(run(false)).toBeGreaterThan(0);
    expect(run(true)).toBe(0);
  });

  it('measures only in the start posture, never after the set started', () => {
    const c = new RepCounter({ minRepMs: 400 });
    c.setSignal(KNEE, 'side:0');
    c.setSettled(true);
    for (let t = 0; t < 1000; t += 33) c.update(t, 175);
    const before = c.noise!.sigma;
    expect(before).toBe(0);
    // A rep, then a very noisy rest: the estimate stays.
    const rand = seededNormal(9);
    let t = 1000;
    for (; t < 1700; t += 33) c.update(t, 175 - ((t - 1000) / 700) * 85);
    for (; t < 2400; t += 33) c.update(t, 90 + ((t - 1700) / 700) * 85);
    for (; t < 5000; t += 33) c.update(t, 175 + 5 * rand());
    expect(c.noise!.sigma).toBe(before);
  });
});

describe('RepCounter: re-anchor needs half a rep (R09)', () => {
  it('does not split a deep squat at a bounce of a third of the rep', () => {
    const c = new RepCounter({ minRepMs: 400 });
    c.setSignal(KNEE, 'side:0');
    const seq: Array<[number, number]> = [];
    const push = (to: number, ms: number) => {
      const [t0, v0] = seq.at(-1) ?? [0, 175];
      const n = Math.round(ms / 66.7);
      for (let i = 1; i <= n; i++)
        seq.push([t0 + (i * ms) / n, v0 + ((to - v0) * i) / n]);
    };
    seq.push([0, 175]);
    push(175, 600);
    for (let r = 0; r < 4; r++) {
      push(65, 800);
      if (r === 2) {
        // 30° bounce at the bottom, as in squat-mendeley-s001-good-side.
        push(95, 130);
        push(68, 200);
      }
      push(175, 800);
      push(175, 200);
    }
    let n = 0;
    for (const [t, v] of seq) n += c.update(t, v).length;
    expect(n).toBe(4);
  });
});

describe('RepCounter: a set starts from its rest level (R09)', () => {
  it('does not count a half cycle that starts part-way down', () => {
    const c = new RepCounter({ minRepMs: 400 });
    c.setSignal(KNEE, 'side:0');
    const seq: Array<[number, number]> = [];
    const push = (to: number, ms: number) => {
      const [t0, v0] = seq.at(-1)!;
      const n = Math.round(ms / 66.7);
      for (let i = 1; i <= n; i++)
        seq.push([t0 + (i * ms) / n, v0 + ((to - v0) * i) / n]);
    };
    // The counter starts at 130° on the way down (squat-mendeley-s013-bad).
    seq.push([0, 130]);
    push(80, 500);
    push(172, 900);
    for (let r = 0; r < 3; r++) {
      push(78, 900);
      push(172, 900);
    }
    let n = 0;
    for (const [t, v] of seq) n += c.update(t, v).length;
    expect(n).toBe(3);
  });
});

describe('ExerciseEngine: late decisions do not cut the first rep (R09)', () => {
  it('counts a rep started before the posture gate accepted the pose', () => {
    // The first squat starts 100 ms into the clip, well inside the gate's
    // acceptance delay and the camera view's settling time.
    const frames = squatFrames({ reps: 3, restMs: 400 }).filter(
      (f) => f.t >= 900
    );
    const e = new ExerciseEngine(SQUAT);
    for (const f of frames) e.process(f);
    expect(e.summary().reps.total).toBe(3);
  });

  it('emits SIGNAL_TOO_NOISY once when the start posture is very noisy', () => {
    const run = (noise: number) => {
      const e = new ExerciseEngine(SQUAT);
      const frames = squatFrames({ reps: 3, noise, seed: 5, leadMs: 3000 });
      return frames.flatMap((f) => e.process(f));
    };
    expect(run(0.003).some((x) => x.type === 'SIGNAL_TOO_NOISY')).toBe(false);
    const noisy = run(0.02).filter((x) => x.type === 'SIGNAL_TOO_NOISY');
    expect(noisy.length).toBe(1);
    expect(noisy[0]).toMatchObject({ measure: 'knee', limit: 42.5 });
  });
});

describe('Counting at 7.5–30 fps with arrival jitter and noise (R09)', () => {
  const RATES = [7.5, 10, 15, 30];

  it.each(RATES)('counts 5 squats at %s fps', (fps) => {
    for (const seed of [1, 2, 3]) {
      const all = squatFrames({ reps: 5, noise: 0.003, seed });
      // Keep the frame nearest each jittered tick of the target rate.
      const rand = seededNormal(seed + 10);
      const step = 1000 / fps;
      const picked = [];
      let last = -Infinity;
      for (let i = 0; i * step <= all.at(-1)!.t; i++) {
        const want = i * step + 0.2 * step * Math.tanh(rand());
        const f = all.reduce((a, b) =>
          Math.abs(b.t - want) < Math.abs(a.t - want) ? b : a
        );
        if (f.t > last) {
          picked.push(f);
          last = f.t;
        }
      }
      const e = new ExerciseEngine(SQUAT);
      for (const f of picked) e.process(f);
      expect({ fps, seed, reps: e.summary().reps.total }).toEqual({
        fps,
        seed,
        reps: 5,
      });
    }
  });

  it('a jittered sine is still one cycle per period at 7.5 fps', () => {
    const c = new RepCounter({ minRepMs: 400 });
    c.setSignal(KNEE, 'side:0');
    const pts = sample(
      (t) =>
        t < 1500
          ? 175
          : 132.5 + 42.5 * Math.cos((2 * Math.PI * (t - 1500)) / 2500),
      1500 + 6 * 2500 + 600,
      1000 / 7.5,
      0.2
    );
    let n = 0;
    for (const p of pts) n += c.update(p.t, p.v).length;
    expect(n).toBe(6);
  });
});

describe('One Euro at large frame intervals (R09, red-team note)', () => {
  /** Std of the filtered output of white noise sampled at `fps`. */
  function filteredStd(fps: number): number {
    const f = new OneEuroFilter();
    const rand = seededNormal(21);
    const out: number[] = [];
    // Landmark-sized noise (σ 0.004 of the frame), where the speed term of
    // the filter stays small.
    for (let i = 0; i < 4000; i++) {
      out.push(f.filter(0.5 + 0.004 * rand(), (i * 1000) / fps));
    }
    const tail = out.slice(200);
    const m = tail.reduce((a, b) => a + b, 0) / tail.length;
    return Math.sqrt(tail.reduce((a, b) => a + (b - m) ** 2, 0) / tail.length);
  }

  it('passes more of each sample at 10 fps than at 30 fps (time-correct cutoff)', () => {
    // The cutoff is in Hz: with fewer samples per second each one weighs
    // more (a = r / (r + 1) grows with dt), so the per-sample noise after
    // the filter is higher (~1.5× here). This is expected, not a bug: the
    // in-session noise floor is measured after the filter, at the real
    // frame rate, so the threshold follows it.
    const s30 = filteredStd(30);
    const s10 = filteredStd(10);
    expect(s10 / s30).toBeGreaterThan(1.3);
    expect(s10 / s30).toBeLessThan(2.2);
  });
});
