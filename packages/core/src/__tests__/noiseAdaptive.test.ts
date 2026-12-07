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
  it('measures the typical peak-to-peak jitter and ignores slow drift', () => {
    const rand = seededNormal(11);
    const f = new NoiseFloor(false);
    for (let i = 0; i < 300; i++) {
      // 2 units of white noise on a slow drift of 20 units over 10 s:
      // 15 samples per 500 ms window span about 3.5 σ.
      f.add(i * 33.3, 170 + (20 * i) / 300 + 2 * rand());
    }
    expect(f.ready).toBe(true);
    expect(f.jitter).toBeGreaterThan(5.5);
    expect(f.jitter).toBeLessThan(8);
  });

  it('is in excursion units, whether the jitter is fast or smooth', () => {
    // ±1 at 15 Hz (white-like at 30 fps) and ±1 at 2.5 Hz (what a low-pass
    // filter leaves): the same excursion, the same floor. Second
    // differences would differ by more than 10 times.
    const floor = (hz: number) => {
      const f = new NoiseFloor(false);
      for (let i = 0; i < 150; i++) {
        const t = i * 33.3;
        f.add(t, 100 + Math.cos(2 * Math.PI * hz * (t / 1000)));
      }
      return f.jitter;
    };
    expect(floor(15)).toBeGreaterThan(1.6);
    expect(floor(2.5)).toBeGreaterThan(1.6);
    expect(floor(15) / floor(2.5)).toBeGreaterThan(0.8);
    expect(floor(15) / floor(2.5)).toBeLessThan(1.25);
  });

  it('is not ready before one window of start posture', () => {
    const f = new NoiseFloor(false);
    for (let i = 0; i < 13; i++) f.add(i * 33, 1);
    // 13 samples over 396 ms: less than the window.
    expect(f.ready).toBe(false);
    expect(Number.isNaN(f.jitter)).toBe(true);
    for (let i = 13; i < 20; i++) f.add(i * 33, 1);
    expect(f.ready).toBe(true);
    expect(f.jitter).toBe(0);
  });

  it('needs enough samples in a window (a stalled stream is not measured)', () => {
    const f = new NoiseFloor(false);
    for (let i = 0; i < NOISE_MIN_SAMPLES - 1; i++) f.add(i * 300, 1);
    expect(f.ready).toBe(false);
  });

  it('is in fractions of the rest value for `scale: rest` signals', () => {
    const rand = seededNormal(5);
    const f = new NoiseFloor(true);
    // σ 1% of rest: a 500 ms window at 30 fps spans about 3.3%.
    for (let i = 0; i < 200; i++) f.add(i * 33, 0.5 + 0.005 * rand());
    expect(f.jitter).toBeGreaterThan(0.025);
    expect(f.jitter).toBeLessThan(0.042);
  });

  it('does not join two stretches across a break', () => {
    const f = new NoiseFloor(false);
    for (let i = 0; i < 20; i++) f.add(i * 33, 10);
    f.break();
    // A jump of 50 between the stretches is not jitter.
    for (let i = 20; i < 40; i++) f.add(i * 33, 60);
    expect(f.jitter).toBeCloseTo(0, 9);
  });

  it('uses frame times, so uneven spacing is fine', () => {
    const f = new NoiseFloor(false);
    // A straight line sampled at uneven times has no jitter.
    for (const t of [0, 30, 100, 120, 200, 260, 330, 400, 480, 520, 600]) {
      f.add(t, 3 * t);
    }
    expect(f.jitter).toBeCloseTo(0, 9);
  });
});

describe('RepCounter: noise threshold', () => {
  /**
   * Start posture with jitter alternating ±`half` every frame: a range of
   * 2 × `half` that never leaves rest while it is below the content value.
   */
  function counterWithNoise(sig: CounterSignal, half: number, noiseK?: number) {
    const c = new RepCounter({ minRepMs: 400, noiseK });
    c.setSignal(sig, 'side:0');
    c.setSettled(true);
    const rest = sig.scale === 'rest' ? 0.5 : 175;
    let t = 0;
    for (let i = 0; t < 2000; t += 33, i++) {
      c.update(t, rest + (i % 2 ? half : -half));
    }
    return { c, t, rest };
  }

  it('keeps the content value when the start posture is quiet', () => {
    const { c } = counterWithNoise(KNEE, 0.2);
    expect(c.noise!.minAmplitude).toBe(22);
    expect(c.noise!.tooNoisy).toBe(false);
  });

  it('raises the minimum to k × jitter on a noisy signal', () => {
    // ±14: a range of 28°, above the content value of 22°.
    const { c } = counterWithNoise(KNEE, 14);
    const n = c.noise!;
    expect(n.jitter).toBeGreaterThan(22 / NOISE_K);
    expect(n.minAmplitude).toBeCloseTo(NOISE_K * n.jitter, 6);
    expect(n.minAmplitude).toBeGreaterThan(22);
  });

  it('caps it at half the ROM span', () => {
    // ±8 at k = 4: 64° asked for, above half the 85° span.
    const { c } = counterWithNoise(KNEE, 8, 4);
    const n = c.noise!;
    expect(n.limit).toBe(NOISE_ROM_LIMIT * 85);
    expect(n.minAmplitude).toBe(n.limit);
    // The jitter itself (about 16°) is below the limit: still countable.
    expect(n.tooNoisy).toBe(false);
  });

  it('says the signal is too noisy from the jitter alone, whatever k (R10)', () => {
    // ±24: a range of 48°, above half the 85° span (42.5°).
    for (const k of [0, 1, 4]) {
      const n = counterWithNoise(KNEE, 24, k).c.noise!;
      expect(n.jitter).toBeGreaterThan(n.limit);
      expect(n.tooNoisy).toBe(true);
    }
    // k = 0 keeps the content value as the minimum.
    expect(counterWithNoise(KNEE, 24, 0).c.noise!.minAmplitude).toBe(22);
  });

  it('ignores swings below k × jitter that the content value would count', () => {
    // Knee jitter of 30° below rest in the start posture (range 30°,
    // threshold k × 30° = 30°): swings of 26° pass the content value (22°)
    // but not the measured floor; swings of 80° still count.
    const run = (settled: boolean, swing: number) => {
      const c = new RepCounter({ minRepMs: 400 });
      c.setSignal(KNEE, 'side:0');
      let n = 0;
      let i = 0;
      for (let t = 0; t < 30000; t += 33, i++) {
        c.setSettled(settled);
        const s =
          t < 3000
            ? i % 2
              ? 0
              : -30
            : -(swing / 2) * (1 - Math.cos((2 * Math.PI * (t - 3000)) / 2400));
        n += c.update(t, 175 + s).length;
      }
      return n;
    };
    expect(run(false, 26)).toBeGreaterThan(5);
    expect(run(true, 26)).toBe(0);
    expect(run(true, 80)).toBeGreaterThan(5);
  });

  it('measures only in the start posture, never after the set started', () => {
    const c = new RepCounter({ minRepMs: 400 });
    c.setSignal(KNEE, 'side:0');
    c.setSettled(true);
    for (let t = 0; t < 1000; t += 33) c.update(t, 175);
    const before = c.noise!.jitter;
    expect(before).toBeCloseTo(0, 9);
    // A rep, then a very noisy rest: the estimate stays.
    const rand = seededNormal(9);
    let t = 1000;
    for (; t < 1700; t += 33) c.update(t, 175 - ((t - 1000) / 700) * 85);
    for (; t < 2400; t += 33) c.update(t, 90 + ((t - 1700) / 700) * 85);
    for (; t < 5000; t += 33) c.update(t, 175 + 5 * rand());
    expect(c.noise!.jitter).toBeCloseTo(before, 9);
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
    expect(run(0.03).some((x) => x.type === 'SIGNAL_TOO_NOISY')).toBe(false);
    // Jitter above the content value no longer ends the measure (R09).
    expect(run(0.06).some((x) => x.type === 'SIGNAL_TOO_NOISY')).toBe(false);
    const noisy = run(0.1).filter((x) => x.type === 'SIGNAL_TOO_NOISY');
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
