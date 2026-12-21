/**
 * ADR-0026 (R17, F2): a start-posture window that a smooth curve explains,
 * at least the content minimum amplitude, is movement, not jitter. The
 * posture gate can settle during a rep (a fast start, a fast tempo); as
 * jitter such a window switched the set to timer mode.
 */
import { describe, expect, it } from '@jest/globals';
import {
  MOVEMENT_QUAD_SHARE,
  NoiseFloor,
  RepCounter,
  detrendedRange,
  quadraticRange,
} from '../index';
import type { CounterSignal } from '../exercise';
import { seededNormal } from '../synth';

const KNEE: CounterSignal = {
  measure: 'knee',
  direction: 'decrease',
  minAmplitude: 22,
  rom: { start: 175, target: 90, minPct: 80 },
};

/** Points of `f` every 33 ms over [from, to]. */
function pts(f: (t: number) => number, from: number, to: number) {
  const out: Array<{ t: number; v: number }> = [];
  for (let t = from; t <= to; t += 33) out.push({ t, v: f(t) });
  return out;
}

describe('quadraticRange', () => {
  it('is zero on a parabola and on a line', () => {
    expect(quadraticRange(pts((t) => 3 * t, 0, 500))).toBeCloseTo(0, 6);
    expect(
      quadraticRange(pts((t) => 100 - ((t - 250) / 100) ** 2, 0, 500))
    ).toBeCloseTo(0, 6);
  });

  it('keeps most of frame-to-frame jitter', () => {
    const p = pts((t) => (Math.round(t / 33) % 2 ? 14 : -14), 0, 500);
    expect(quadraticRange(p)).toBeGreaterThan(0.9 * detrendedRange(p));
    const rand = seededNormal(4);
    const w = pts(() => 2 * rand(), 0, 500);
    expect(quadraticRange(w)).toBeGreaterThan(
      MOVEMENT_QUAD_SHARE * detrendedRange(w)
    );
  });

  it('removes most of a rep turning at its bottom', () => {
    // 500 ms around the bottom of an 800 ms rep from 175° to 90°.
    const p = pts(
      (t) => 132.5 + 42.5 * Math.cos((2 * Math.PI * t) / 800),
      150,
      650
    );
    expect(quadraticRange(p)).toBeLessThan(
      MOVEMENT_QUAD_SHARE * detrendedRange(p)
    );
  });
});

describe('NoiseFloor: windows of movement (ADR-0026)', () => {
  // An 800 ms rep from 175° to 90°, from mid-descent through the bottom.
  const descent = (t: number) =>
    132.5 + 42.5 * Math.cos((2 * Math.PI * (t + 200)) / 800);

  it('does not take a smooth movement as jitter, and says it saw one', () => {
    const f = new NoiseFloor(false, 22);
    for (const p of pts(descent, 0, 500)) f.add(p.t, p.v);
    expect(f.sawMovement).toBe(true);
    expect(f.ready).toBe(false);
    expect(Number.isNaN(f.jitter)).toBe(true);
    f.break();
    expect(f.sawMovement).toBe(false);
  });

  it('without a content minimum every window is jitter (as before)', () => {
    const f = new NoiseFloor(false);
    for (const p of pts(descent, 0, 500)) f.add(p.t, p.v);
    expect(f.sawMovement).toBe(false);
    expect(f.ready).toBe(true);
    expect(f.jitter).toBeGreaterThan(22);
  });

  it('keeps jitter above the minimum when it does not follow a curve', () => {
    const f = new NoiseFloor(false, 22);
    // ±14 every frame: a range of 28, above 22.
    for (const p of pts(
      (t) => 175 + (Math.round(t / 33) % 2 ? 14 : -14),
      0,
      2000
    )) {
      f.add(p.t, p.v);
    }
    expect(f.sawMovement).toBe(false);
    expect(f.jitter).toBeGreaterThan(22);
  });

  it('keeps smooth windows below the minimum (quiet start posture)', () => {
    const f = new NoiseFloor(false, 22);
    for (const p of pts((t) => 175 + 2 * Math.sin(t / 300), 0, 2000)) {
      f.add(p.t, p.v);
    }
    expect(f.sawMovement).toBe(false);
    expect(f.ready).toBe(true);
    expect(f.jitter).toBeLessThan(5);
  });

  it('measures `scale: rest` windows in fractions of the level', () => {
    // A 1 s rep dropping 30% of the level, from mid-descent through the
    // bottom (content minimum 13%).
    const drop = (t: number) =>
      0.5 * (1 - 0.15 * (1 - Math.cos((2 * Math.PI * (t + 250)) / 1000)));
    const moving = new NoiseFloor(true, 0.13);
    for (const p of pts(drop, 0, 500)) moving.add(p.t, p.v);
    expect(moving.sawMovement).toBe(true);
    // The same rep is below a minimum of 40%: kept as jitter.
    const kept = new NoiseFloor(true, 0.4);
    for (const p of pts(drop, 0, 500)) kept.add(p.t, p.v);
    expect(kept.sawMovement).toBe(false);
    expect(kept.ready).toBe(true);
  });
});

describe('RepCounter: the gate settles during a fast rep (ADR-0026)', () => {
  it('counts the set instead of calling the signal too noisy', () => {
    // Reps of 800 ms from 175° to 90°, measured from mid-descent: a window
    // of the rep reads 55° of "jitter", above half the 85° span, and the
    // set used to switch to timer mode.
    const c = new RepCounter({ minRepMs: 400 });
    c.setSignal(KNEE, 'side:0');
    c.setSettled(true);
    const period = 800;
    let reps = 0;
    for (let t = 0; t <= 8 * period; t += 33) {
      const v =
        132.5 + 42.5 * Math.cos((2 * Math.PI * (t + period / 4)) / period);
      reps += c.update(t, v).length;
    }
    const n = c.noise!;
    expect(n.tooNoisy).toBe(false);
    expect(Number.isNaN(n.jitter)).toBe(true);
    expect(n.minAmplitude).toBe(22);
    // The half cycle the counter starts in is not a rep (R09).
    expect(reps).toBe(7);
  });

  it('still measures a quiet start posture before the set', () => {
    const c = new RepCounter({ minRepMs: 400 });
    c.setSignal(KNEE, 'side:0');
    c.setSettled(true);
    const rand = seededNormal(2);
    let t = 0;
    for (; t < 2000; t += 33) c.update(t, 175 + 0.5 * rand());
    const before = c.noise!.jitter;
    expect(before).toBeGreaterThan(0);
    expect(before).toBeLessThan(5);
    for (; t < 8000; t += 33) {
      c.update(t, 132.5 + 42.5 * Math.cos((2 * Math.PI * (t - 2000)) / 1200));
    }
    // Measured before the set; the set does not end in timer mode.
    expect(c.noise!.jitter).toBeCloseTo(before, 0);
    expect(c.noise!.tooNoisy).toBe(false);
  });
});
