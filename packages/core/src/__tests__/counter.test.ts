import { describe, expect, it } from '@jest/globals';
import {
  EVIDENCE,
  RepCounter,
  type CycleTrace,
  type EvidenceParams,
  type PendingChange,
} from '../counter';
import type { BodyUnits } from '../bodyUnits';
import type { CounterSignal } from '../exercise';
import type { RepRecord } from '../metrics';

const KNEE: CounterSignal = {
  measure: 'knee',
  direction: 'decrease',
  minAmplitude: 45,
  rom: { start: 175, target: 90, minPct: 80 },
};

const FPS = 30;
const DT = 1000 / FPS;

type Seg = { to: number; ms: number };

/** Piecewise-linear signal sampled at 30 fps, starting at `from`. */
function signal(from: number, segs: Seg[]): number[] {
  const out = [from];
  let v = from;
  for (const s of segs) {
    const n = Math.max(1, Math.round(s.ms / DT));
    for (let i = 1; i <= n; i++) out.push(v + ((s.to - v) * i) / n);
    v = s.to;
  }
  return out;
}

/** One rep: down to `bottom` and back to `top`. */
function rep(bottom: number, top = 175, downMs = 700, upMs = 700): Seg[] {
  return [
    { to: bottom, ms: downMs },
    { to: top, ms: upMs },
  ];
}

function run(
  values: number[],
  sig: CounterSignal = KNEE,
  opts: { minRepMs?: number; countAt?: 'peak' | 'cycleEnd' } = {}
): { reps: Array<{ t: number; rep: RepRecord }>; counter: RepCounter } {
  const counter = new RepCounter({
    minRepMs: opts.minRepMs ?? 400,
    countAt: opts.countAt,
  });
  counter.setSignal(sig, 'side:0');
  const reps: Array<{ t: number; rep: RepRecord }> = [];
  values.forEach((v, i) => {
    const t = i * DT;
    for (const r of counter.update(t, v)) reps.push({ t, rep: r });
  });
  return { reps, counter };
}

const hold = (v: number, ms: number): Seg => ({ to: v, ms });

describe('RepCounter: counting', () => {
  it('counts a set of squats; rep 1 is reported when rep 2 confirms it', () => {
    const segs = [hold(175, 1000)];
    for (let i = 0; i < 5; i++) segs.push(...rep(85), hold(175, 200));
    const { reps } = run(signal(175, segs));
    expect(reps.map((r) => r.rep.index)).toEqual([1, 2, 3, 4, 5]);
    // Both first reps arrive on the same frame, with their own countT.
    expect(reps[0]!.t).toBe(reps[1]!.t);
    expect(reps[0]!.rep.countT).toBeLessThan(reps[1]!.rep.countT);
    expect(reps.every((r) => r.rep.outcome === 'valid')).toBe(true);
    // Counted when 65% of the way back: before the person is fully up.
    const firstEnd = 1000 + 700 + 700 * 0.65;
    expect(Math.abs(reps[0]!.rep.countT - firstEnd)).toBeLessThan(2 * DT);
  });

  it('counts reps that never return to full extension (relative return)', () => {
    // Top only 150 instead of 175: an absolute "up ≥ 155" threshold misses
    // every rep, the relative return does not.
    const segs = [hold(150, 500)];
    for (let i = 0; i < 6; i++) segs.push(...rep(80, 150, 500, 500));
    expect(run(signal(150, segs)).reps).toHaveLength(6);
  });

  it('does not count a single dip (picking something up) in a rest', () => {
    const segs = [hold(175, 2000), ...rep(60), hold(175, 6000)];
    expect(run(signal(175, segs)).reps).toHaveLength(0);
  });

  it('does not start a set on two dissimilar cycles', () => {
    // A deep crouch then a small dip a few seconds later.
    const segs = [
      hold(175, 1000),
      ...rep(40, 175, 1500, 1500),
      hold(175, 1000),
      ...rep(125, 175, 300, 300),
      hold(175, 3000),
    ];
    expect(run(signal(175, segs)).reps).toHaveLength(0);
  });

  it('does not pair two similar cycles far apart in time', () => {
    const segs = [
      hold(175, 500),
      ...rep(80),
      hold(175, 5000),
      ...rep(80),
      hold(175, 500),
    ];
    expect(run(signal(175, segs)).reps).toHaveLength(0);
  });

  it('ignores movements smaller than minAmplitude', () => {
    const segs = [hold(175, 500)];
    for (let i = 0; i < 8; i++) segs.push(...rep(140, 175, 400, 400));
    expect(run(signal(175, segs)).reps).toHaveLength(0);
  });

  it('ignores cycles faster than minRepMs', () => {
    const segs = [hold(175, 500)];
    for (let i = 0; i < 8; i++) segs.push(...rep(90, 175, 120, 120));
    expect(run(signal(175, segs)).reps).toHaveLength(0);
  });

  it('ends the set after a long pause: the next rep needs a partner again', () => {
    const set = () => {
      const s: Seg[] = [];
      for (let i = 0; i < 3; i++) s.push(...rep(85), hold(175, 100));
      return s;
    };
    const lone = [hold(175, 8000), ...rep(85), hold(175, 8000)];
    const { reps } = run(signal(175, [hold(175, 500), ...set(), ...lone]));
    expect(reps).toHaveLength(3);
  });
});

describe('RepCounter: no double counting', () => {
  it('a bounce at the bottom smaller than 65% of the rep is one rep', () => {
    const segs = [hold(175, 500)];
    for (let i = 0; i < 4; i++) {
      segs.push(
        { to: 80, ms: 600 },
        { to: 115, ms: 200 }, // bounce up 35° (< 45° minimum, < 65%)
        { to: 85, ms: 200 },
        { to: 175, ms: 600 },
        hold(175, 200)
      );
    }
    expect(run(signal(175, segs)).reps).toHaveLength(4);
  });

  it('jitter around the threshold does not create extra reps', () => {
    const base = [hold(175, 500)];
    for (let i = 0; i < 5; i++) base.push(...rep(85), hold(175, 300));
    const values = signal(175, base).map(
      (v, i) => v + 3 * Math.sin(i * 1.7) + 2 * Math.cos(i * 0.9)
    );
    expect(run(values).reps).toHaveLength(5);
  });

  it('peak mode counts once per cycle, at the peak, inside a set', () => {
    const RAISE: CounterSignal = {
      measure: 'armRaise',
      direction: 'increase',
      minAmplitude: 30,
      rom: { start: 15, target: 90, minPct: 80 },
    };
    const segs = [hold(15, 500)];
    for (let i = 0; i < 5; i++) segs.push(...rep(95, 15, 600, 600));
    const { reps } = run(signal(15, segs), RAISE, { countAt: 'peak' });
    expect(reps.map((r) => r.rep.index)).toEqual([1, 2, 3, 4, 5]);
    // The third rep opens the set (ADR-0010: 0.8 evidence per cycle before
    // the noise is known); from rep 4 on the set is active: counted on the
    // way up, at the peak.
    const fourth = reps[3]!;
    expect(fourth.t).toBe(fourth.rep.countT);
    const start4 = 500 + 3 * 1200;
    expect(fourth.t).toBeLessThan(start4 + 600 + DT);
    // The record is completed with the way down afterwards.
    expect(fourth.rep.endT).toBeGreaterThan(fourth.t);
  });
});

describe('RepCounter: grading', () => {
  it('counts shallow reps and grades them partial', () => {
    const segs = [hold(175, 500)];
    for (const bottom of [85, 85, 120, 120, 85]) {
      segs.push(...rep(bottom), hold(175, 200));
    }
    const { reps } = run(signal(175, segs));
    expect(reps.map((r) => r.rep.outcome)).toEqual([
      'valid',
      'valid',
      'partial',
      'partial',
      'valid',
    ]);
    expect(reps[2]!.rep.romPct).toBe(Math.round(((175 - 120) / 85) * 100));
    expect(reps[2]!.rep.romAngle).toBe(120);
  });

  it('measures `rest`-scaled signals as a ratio of the rest value', () => {
    const HIP: CounterSignal = {
      measure: 'hipHeight',
      direction: 'decrease',
      scale: 'rest',
      minAmplitude: 0.08,
      rom: { start: 1, target: 0.5, minPct: 80 },
    };
    // Hip height in image units: 0.4 standing (far camera); 0.2 = half.
    const segs = [hold(0.4, 500)];
    for (const b of [0.2, 0.2, 0.3]) segs.push(...rep(b, 0.4), hold(0.4, 200));
    const { reps } = run(signal(0.4, segs), HIP);
    expect(reps).toHaveLength(3);
    expect(reps[0]!.rep.romAngle).toBeCloseTo(0.5, 2);
    expect(reps[0]!.rep.outcome).toBe('valid');
    expect(reps[2]!.rep.romPct).toBe(50);
    expect(reps[2]!.rep.outcome).toBe('partial');
    // The same motion 2x farther from the camera counts the same.
    const far = run(
      signal(0.4, segs).map((v) => v / 2),
      HIP
    ).reps;
    expect(far.map((r) => r.rep.romPct)).toEqual(reps.map((r) => r.rep.romPct));
  });

  it('collects faults seen during the peak of a rep', () => {
    const counter = new RepCounter({ minRepMs: 400 });
    counter.setSignal(KNEE, 'side:0');
    // Three reps: the set opens on the third (ADR-0010) and counts all.
    const values = signal(175, [
      hold(175, 300),
      ...rep(85),
      ...rep(85),
      ...rep(85),
      hold(175, 100),
    ]);
    const reps: RepRecord[] = [];
    values.forEach((v, i) => {
      if (i > 25 && i < 35) counter.addFaults([['squat.torsoLean', 'warn']]);
      if (i === 30) counter.addFaults([['squat.x', 'danger']]);
      reps.push(...counter.update(i * DT, v));
    });
    expect(reps[0]!.faults.map((f) => f.ruleId)).toEqual([
      'squat.torsoLean',
      'squat.x',
    ]);
    expect(reps[0]!.outcome).toBe('rejected');
    expect(reps[1]!.faults).toEqual([]);
    expect(reps[2]!.faults).toEqual([]);
  });
});

describe('RepCounter: signal and state', () => {
  it('a signal switch abandons the cycle in progress, keeps the set', () => {
    const counter = new RepCounter({ minRepMs: 400 });
    counter.setSignal(KNEE, 'side:0');
    const values = signal(175, [
      hold(175, 300),
      ...rep(85),
      ...rep(85),
      ...rep(85),
    ]);
    let n = 0;
    values.forEach((v, i) => (n += counter.update(i * DT, v).length));
    expect(n).toBe(3);
    expect(counter.active).toBe(true);
    // Half a rep, then the view changes: that rep is lost.
    let t = values.length * DT;
    for (const v of signal(175, [{ to: 85, ms: 600 }])) {
      n += counter.update((t += DT), v).length;
    }
    counter.setSignal({ ...KNEE, measure: 'hip' }, 'front:0');
    expect(counter.state).toBe('rest');
    for (const v of signal(85, [{ to: 175, ms: 600 }, ...rep(85)])) {
      n += counter.update((t += DT), v).length;
    }
    expect(counter.active).toBe(true);
    expect(n).toBe(4);
    // The same key again is not a switch.
    counter.setSignal(KNEE, 'front:0');
    expect(counter.signalKey).toBe('front:0');
  });

  it('re-anchors on a stale rest value (lying flat before bending the knees)', () => {
    const SITUP: CounterSignal = {
      measure: 'hip',
      direction: 'decrease',
      minAmplitude: 35,
    };
    // Lying flat (178) once, then sit-ups between 100 (lying, knees bent)
    // and 40 (sitting up): never back to 65% of the way to 178.
    const segs = [hold(178, 1000)];
    for (let i = 0; i < 5; i++)
      segs.push({ to: 40, ms: 700 }, { to: 100, ms: 700 });
    segs.push(hold(100, 500));
    const { reps } = run(signal(178, segs), SITUP);
    expect(reps).toHaveLength(5);
  });

  it('reports the rest/peak zone and a still rest pose', () => {
    const counter = new RepCounter({ minRepMs: 400 });
    expect(counter.zone()).toBeNull();
    expect(Number.isNaN(counter.referenceAmplitude)).toBe(true);
    expect(counter.update(0, 170)).toEqual([]);
    counter.setSignal(KNEE, 'side:0');
    const values = signal(175, [hold(175, 800)]);
    values.forEach((v, i) => counter.update(i * DT, v));
    expect(counter.atRestStill).toBe(true);
    expect(counter.zone()).toBe('rest');
    let t = values.length * DT;
    for (const v of signal(175, [{ to: 120, ms: 400 }])) {
      counter.update((t += DT), v);
    }
    expect(counter.atRestStill).toBe(false);
    expect(counter.state).toBe('peak');
    expect(counter.zone()).toBe('peak');
    expect(counter.update((t += DT), Number.NaN)).toEqual([]);
  });

  it('abandon() and reset() clear the set', () => {
    const { counter } = run(
      signal(175, [hold(175, 300), ...rep(85), ...rep(85), ...rep(85)])
    );
    expect(counter.active).toBe(true);
    counter.abandon();
    expect(counter.active).toBe(false);
    counter.reset();
    expect(counter.signalKey).toBeNull();
    expect(counter.zone()).toBeNull();
  });
});

describe('RepCounter: first rep of a set (QC-R07 rule a)', () => {
  it('counts a shallower first rep once the set is confirmed, as partial', () => {
    // After the countdown: a shallow first squat (amplitude 50), then deep
    // ones (amplitude 105, more than twice as deep: not alike the first).
    const segs = [hold(175, 1000), ...rep(125), hold(175, 300)];
    for (let i = 0; i < 3; i++) segs.push(...rep(70), hold(175, 300));
    const { reps } = run(signal(175, segs));
    expect(reps.map((r) => r.rep.index)).toEqual([1, 2, 3, 4]);
    expect(reps[0]!.rep.outcome).toBe('partial');
    expect(reps.slice(1).every((r) => r.rep.outcome === 'valid')).toBe(true);
    // The three first reps arrive together, each with its own countT.
    expect(reps[0]!.t).toBe(reps[2]!.t);
    expect(reps[0]!.rep.countT).toBeLessThan(reps[1]!.rep.countT);
  });

  it('does not count a first cycle that starts halfway down', () => {
    // The clip (or the camera) starts at 120°, already going down.
    const segs = [{ to: 70, ms: 500 }, hold(175, 700), hold(175, 300)];
    for (let i = 0; i < 3; i++) segs.push(...rep(70), hold(175, 300));
    const { reps } = run(signal(120, segs));
    expect(reps).toHaveLength(3);
  });

  it('does not count a stray movement long before the set', () => {
    const segs = [hold(175, 500), ...rep(125), hold(175, 5000)];
    for (let i = 0; i < 3; i++) segs.push(...rep(70), hold(175, 300));
    expect(run(signal(175, segs)).reps).toHaveLength(3);
  });

  it('still needs two alike cycles: a lone first rep never counts', () => {
    const segs = [
      hold(175, 1000),
      ...rep(125),
      hold(175, 300),
      ...rep(70),
      hold(175, 6000),
    ];
    expect(run(signal(175, segs)).reps).toHaveLength(0);
  });

  it('forgets the held cycle when the signal changes', () => {
    const counter = new RepCounter({ minRepMs: 400 });
    counter.setSignal(KNEE, 'side:0');
    const first = signal(175, [hold(175, 1000), ...rep(125), hold(175, 300)]);
    let t = 0;
    for (const v of first) counter.update((t += DT), v);
    counter.setSignal(KNEE, 'side:1');
    const out: RepRecord[] = [];
    const rest: Seg[] = [hold(175, 300)];
    for (let i = 0; i < 3; i++) rest.push(...rep(70), hold(175, 300));
    for (const v of signal(175, rest))
      out.push(...counter.update((t += DT), v));
    expect(out).toHaveLength(3);
  });
});

describe('RepCounter: a set starts from the rest posture (R08)', () => {
  // Sit-up, side view: head-hip angle from 115° (lying) to 30° (sitting up).
  const HEAD_HIP: CounterSignal = {
    measure: 'headHip',
    direction: 'decrease',
    minAmplitude: 18,
    rom: { start: 115, target: 30, minPct: 70 },
  };
  /** Rocking while seated: 40° → 15° → 40°, far past the middle of the ROM. */
  const rock = (): Seg[] => [hold(15, 300), hold(40, 300), hold(40, 300)];

  it('does not count alike cycles that rest at the far end of the ROM', () => {
    const segs = [hold(40, 1000)];
    for (let i = 0; i < 4; i++) segs.push(...rock());
    expect(run(signal(40, segs), HEAD_HIP).reps).toHaveLength(0);
  });

  it('counts the same cycles when they leave from the start side', () => {
    const segs = [hold(100, 1000)];
    for (let i = 0; i < 4; i++)
      segs.push(hold(75, 300), hold(100, 300), hold(100, 300));
    expect(run(signal(100, segs), HEAD_HIP).reps).toHaveLength(4);
  });

  it('still counts a real set after rocking at the far end', () => {
    const segs = [hold(40, 1000)];
    for (let i = 0; i < 3; i++) segs.push(...rock());
    segs.push(hold(115, 1500));
    for (let i = 0; i < 3; i++)
      segs.push(hold(30, 900), hold(115, 900), hold(115, 300));
    const { reps } = run(signal(40, segs), HEAD_HIP);
    expect(reps).toHaveLength(3);
    expect(reps.every((r) => r.rep.outcome === 'valid')).toBe(true);
  });
});

describe('RepCounter: armed state (ADR-0009)', () => {
  function runArmed(
    values: number[],
    plan: (c: RepCounter, t: number) => void,
    armed = false
  ): RepRecord[] {
    const counter = new RepCounter({ minRepMs: 400, armed });
    counter.setSignal(KNEE, 'side:0');
    const reps: RepRecord[] = [];
    values.forEach((v, i) => {
      const t = i * DT;
      plan(counter, t);
      reps.push(...counter.update(t, v));
    });
    return reps;
  }
  const set = (n: number): Seg[] => {
    const segs = [hold(175, 1000)];
    for (let i = 0; i < n; i++) segs.push(...rep(85), hold(175, 200));
    return segs;
  };

  it('counts nothing while disarmed', () => {
    const reps = runArmed(signal(175, set(5)), () => {});
    expect(reps).toHaveLength(0);
  });

  it('counts only cycles that start after arm(); they open a new set', () => {
    // Reps start at 1000 + 1600 i ms; arm at 3000 ms, during rep 2: reps
    // 3-5 count, rep 3 only once rep 4 confirms the new set.
    const reps = runArmed(signal(175, set(5)), (c, t) => {
      if (Math.abs(t - 3000) < DT / 2) c.arm(t);
    });
    expect(reps.map((r) => r.index)).toEqual([1, 2, 3]);
    expect(reps.every((r) => r.startT >= 3000)).toBe(true);
    expect(reps[0]!.startT).toBeGreaterThan(4000);
  });

  it('disarm() stops counting at once and drops the open set', () => {
    const reps = runArmed(
      signal(175, set(5)),
      (c, t) => {
        if (Math.abs(t - 5500) < DT / 2) c.disarm();
      },
      true
    );
    // Reps 1-3 end before 5.5 s (rep 3 counted at 65% of its way back).
    expect(reps).toHaveLength(3);
    expect(reps.every((r) => r.endT < 5500)).toBe(true);
  });

  it('is armed by default, and reset() restores the initial state', () => {
    const c = new RepCounter({ minRepMs: 400 });
    expect(c.armed).toBe(true);
    c.disarm();
    expect(c.armed).toBe(false);
    c.reset();
    expect(c.armed).toBe(true);
    const d = new RepCounter({ minRepMs: 400, armed: false });
    d.arm(0);
    d.reset();
    expect(d.armed).toBe(false);
  });
});

describe('RepCounter: set opening by evidence (ADR-0010)', () => {
  /** Explicit evidence: these tests do not depend on the LOSO choice. */
  function runEv(
    values: number[],
    evidence: Partial<EvidenceParams>,
    sig: CounterSignal = KNEE
  ) {
    const traces: CycleTrace[] = [];
    const counter = new RepCounter({
      minRepMs: 400,
      evidence,
      onCycle: (c) => traces.push(c),
    });
    counter.setSignal(sig, 'side:0');
    const reps: Array<{ t: number; rep: RepRecord }> = [];
    values.forEach((v, i) => {
      const t = i * DT;
      for (const r of counter.update(t, v)) reps.push({ t, rep: r });
    });
    return { reps, traces };
  }
  const reps = (n: number, bottom: number, downMs = 700, upMs = 700) => [
    hold(175, 1000),
    ...Array.from({ length: n }, () => [
      ...rep(bottom, 175, downMs, upMs),
      hold(175, 300),
    ]).flat(),
  ];
  const EQUAL = [1, 1, 1, 1] as const;
  const sure = { threshold: 2, clarityUnknown: 1, weights: EQUAL } as const;

  it('opens on the second of two deep, clear reps and counts both', () => {
    const { reps: r, traces } = runEv(signal(175, reps(2, 90)), sure);
    expect(r.map((x) => x.rep.index)).toEqual([1, 2]);
    expect(traces.map((c) => c.opened)).toEqual([false, true]);
    // A lone cycle is no chain (evidence 0); two deep, clear cycles are 1
    // each (all terms full), traced on the cycle before the one that opens.
    expect(traces[0]!.evidence).toBe(0);
    const two = runEv(signal(175, reps(2, 90)), { ...sure, threshold: 3 });
    expect(two.traces[1]!.evidence).toBeCloseTo(2, 6);
  });

  it('needs a third shallow rep, then counts all three (rule f)', () => {
    // 50° of an 85° span: depth (0.59 − 0.3) / 0.5 ≈ 0.58 per cycle.
    const { reps: r, traces } = runEv(signal(175, reps(4, 125)), sure);
    expect(traces.map((c) => c.opened)).toEqual([false, false, true, false]);
    expect(traces[1]!.evidence).toBeLessThan(2);
    expect(r.map((x) => x.rep.index)).toEqual([1, 2, 3, 4]);
    // Reps 1-3 come out together when the third ends.
    expect(new Set(r.slice(0, 3).map((x) => x.t)).size).toBe(1);
  });

  it('a higher threshold needs more cycles of the same reps', () => {
    const at = (threshold: number) =>
      runEv(signal(175, reps(5, 90)), {
        threshold,
        clarityUnknown: 1,
        weights: EQUAL,
      }).traces.findIndex((c) => c.opened) + 1;
    expect(at(2)).toBe(2);
    expect(at(3)).toBe(3);
    expect(at(4)).toBe(4);
  });

  it('gives less evidence to unclear cycles before the noise is known', () => {
    const half = runEv(signal(175, reps(3, 90)), {
      threshold: 2,
      clarityUnknown: 0.5,
      weights: EQUAL,
    });
    // (1 + 0.5 + 1 + 1) / 4 = 0.875 per cycle: 2 cycles are not enough.
    expect(half.traces[1]!.evidence).toBeCloseTo(1.75, 6);
    expect(half.traces.map((c) => c.opened)).toEqual([false, false, true]);
    expect(half.reps).toHaveLength(3);
  });

  it('gives no evidence to slow cycles (8 s and longer)', () => {
    const slow = runEv(signal(175, reps(3, 90, 6000, 6000)), sure);
    // Cycles over 8 s (leaving rest to coming back): duration term 0,
    // (1 + 1 + 0 + 1) / 4 = 0.75 per cycle.
    expect(slow.traces[1]!.evidence).toBeCloseTo(1.5, 6);
    expect(slow.traces.map((c) => c.opened)).toEqual([false, false, true]);
  });

  it('defaults to the LOSO choice: clarity doubled, 0.5 before the noise', () => {
    expect(EVIDENCE.threshold).toBe(2);
    expect(EVIDENCE.weights).toEqual([1, 2, 1, 1]);
    expect(EVIDENCE.clarityUnknown).toBe(0.5);
    const def = runEv(signal(175, reps(3, 90)), {});
    // No jitter yet: (1 + 2 × 0.5 + 1 + 1) / 5 = 0.8 per cycle, so two deep
    // reps give 1.6 and the third opens the set; all three count.
    expect(def.traces[1]!.evidence).toBeCloseTo(1.6, 6);
    expect(def.traces.map((c) => c.opened)).toEqual([false, false, true]);
    expect(def.reps).toHaveLength(3);
  });

  it('gives no evidence to a cycle far beyond the ROM (lying down)', () => {
    // ROM span 15°; cycles of 75° are 5 spans: not the exercise.
    const small: CounterSignal = {
      ...KNEE,
      minAmplitude: 10,
      rom: { start: 175, target: 160, minPct: 80 },
    };
    const { reps: r, traces } = runEv(signal(175, reps(4, 100)), sure, small);
    expect(traces.length).toBeGreaterThanOrEqual(3);
    expect(traces.every((c) => c.evidence === 0 && !c.opened)).toBe(true);
    expect(r).toHaveLength(0);
  });

  it('constants are ROM fractions, ratios or ms, never frame counts', () => {
    // The same reps at 15 fps open on the same cycle as at 30 fps.
    const at15 = signal(175, reps(4, 125)).filter((_, i) => i % 2 === 0);
    const traces: CycleTrace[] = [];
    const c = new RepCounter({
      minRepMs: 400,
      evidence: sure,
      onCycle: (x) => traces.push(x),
    });
    c.setSignal(KNEE, 'side:0');
    at15.forEach((v, i) => c.update(i * 2 * DT, v));
    expect(traces.map((x) => x.opened)).toEqual([false, false, true, false]);
  });
});

describe('RepCounter: start posture in body units (R11, ADR-0011)', () => {
  /** Push-up style: shoulders above the wrists, a fraction of rest. */
  const LIFT: CounterSignal = {
    measure: 'shoulderLift',
    direction: 'decrease',
    scale: 'rest',
    minAmplitude: 0.12,
    rom: { start: 1, target: 0.5, minPct: 75 },
    start: { unit: 'arm', min: 0.6, reason: 'test: hands under shoulders' },
  };
  const EQUAL = [1, 1, 1, 1] as const;
  const sure = { threshold: 2, clarityUnknown: 1, weights: EQUAL } as const;

  /** A fake body whose arm length the test sets (image units). */
  function body(arm: () => number): BodyUnits {
    return {
      length: (u: string) => (u === 'arm' ? arm() : Number.NaN),
    } as unknown as BodyUnits;
  }

  function runLift(
    restV: number,
    armLen: number | (() => number),
    n = 3,
    sig: CounterSignal = LIFT
  ) {
    const traces: CycleTrace[] = [];
    const counter = new RepCounter({
      minRepMs: 400,
      evidence: sure,
      onCycle: (c) => traces.push(c),
    });
    counter.setSignal(sig, 'side:0');
    const len = typeof armLen === 'number' ? () => armLen : armLen;
    counter.setBody(body(len));
    const segs: Seg[] = [{ to: restV, ms: 1000 }];
    for (let i = 0; i < n; i++) {
      segs.push({ to: restV * 0.45, ms: 700 });
      segs.push({ to: restV, ms: 700 });
      segs.push({ to: restV, ms: 300 });
    }
    const values = signal(restV, segs);
    const reps: RepRecord[] = [];
    const changes: PendingChange[] = [];
    values.forEach((v, i) => {
      reps.push(...counter.update(i * DT, v));
      changes.push(...counter.drainPending());
    });
    return { reps, traces, changes, counter };
  }

  it('counts when the rest is about one arm above the wrists', () => {
    const r = runLift(0.27, 0.27);
    expect(r.reps).toHaveLength(3);
    expect(r.traces[0]!.startRatio).toBeCloseTo(1, 6);
    expect(r.traces[0]!.startUnit).toBeCloseTo(0.27, 6);
    expect(r.traces.some((c) => c.startRefused)).toBe(false);
  });

  it('holds no evidence when the rest is a fifth of an arm (lying down)', () => {
    // Same relative cycles, but the shoulders rest 0.05 above the wrists
    // of a 0.27 arm: ratio 0.19, the supine case of QC-R10 mục 1.
    const r = runLift(0.05, 0.27, 6);
    expect(r.reps).toHaveLength(0);
    expect(r.traces.every((c) => c.startRefused && !c.opened)).toBe(true);
    expect(r.traces[0]!.startRatio).toBeCloseTo(0.05 / 0.27, 6);
  });

  it('passes while the body unit is not estimated yet (logged as NaN)', () => {
    const r = runLift(0.05, Number.NaN);
    expect(r.reps).toHaveLength(3);
    expect(r.traces[0]!.startRatio).toBeNaN();
  });

  it('applies max too, and nothing without a declared start', () => {
    const capped = { ...LIFT, start: { ...LIFT.start!, max: 0.5 } };
    expect(runLift(0.27, 0.27, 3, capped).reps).toHaveLength(0);
    const free = { ...LIFT, start: undefined };
    const r = runLift(0.05, 0.27, 3, free);
    expect(r.reps).toHaveLength(3);
    expect(r.traces[0]!.startRatio).toBeNaN();
  });

  it('a cycle refused by the start posture breaks the held chain', () => {
    // Arm estimate changes after the first cycle: the second is refused.
    let calls = 0;
    const r = runLift(0.27, () => (++calls === 2 ? 1.0 : 0.27), 3);
    expect(r.traces[1]!.startRefused).toBe(true);
    // Chain: [1] → dropped by 2 → [3]: no set yet.
    expect(r.reps).toHaveLength(0);
    expect(r.changes.map((c) => c.kind)).toEqual([
      'pending',
      'cancel',
      'pending',
    ]);
  });
});

describe('RepCounter: provisional count (R11, QC-R10 mục 3)', () => {
  function runP(values: number[], evidence: Partial<EvidenceParams> = {}) {
    const counter = new RepCounter({ minRepMs: 400, evidence });
    counter.setSignal(KNEE, 'side:0');
    const log: Array<{ t: number; reps: number; ch: PendingChange[] }> = [];
    values.forEach((v, i) => {
      const t = i * DT;
      const reps = counter.update(t, v).length;
      const ch = counter.drainPending();
      if (reps || ch.length) log.push({ t, reps, ch });
    });
    return { log, counter };
  }
  const sure = {
    threshold: 2,
    clarityUnknown: 1,
    weights: [1, 1, 1, 1] as const,
  };

  it('shows rep 1 as pending, then confirms it with rep 2 (no cancel)', () => {
    const { log } = runP(
      signal(175, [hold(175, 1000), ...rep(90), hold(175, 300), ...rep(90)]),
      sure
    );
    expect(log).toHaveLength(2);
    expect(log[0]!.ch).toEqual([
      expect.objectContaining({ kind: 'pending', held: 1 }),
    ]);
    expect(log[0]!.reps).toBe(0);
    // The set opens: both reps come out, nothing is cancelled.
    expect(log[1]!.reps).toBe(2);
    expect(log[1]!.ch).toEqual([]);
  });

  it('cancels a lone cycle once no partner can follow it', () => {
    const { log, counter } = runP(
      signal(175, [hold(175, 1000), ...rep(90), hold(175, 5000)]),
      sure
    );
    expect(log.map((x) => x.ch.map((c) => c.kind))).toEqual([
      ['pending'],
      ['cancel'],
    ]);
    // Cancelled when the pair gap (2 s) has passed, not before.
    const pendingT = log[0]!.t;
    expect(log[1]!.t - pendingT).toBeGreaterThan(2000);
    expect(log[1]!.t - pendingT).toBeLessThan(2200);
    expect(counter.heldCount).toBe(0);
  });

  it('a dissimilar cycle cancels the held one and is held itself', () => {
    const { log } = runP(
      signal(175, [
        hold(175, 1000),
        ...rep(90),
        hold(175, 300),
        ...rep(90, 175, 2000, 2000),
      ]),
      sure
    );
    expect(log[1]!.ch).toEqual([
      { kind: 'cancel', dropped: 1 },
      expect.objectContaining({ kind: 'pending', held: 1 }),
    ]);
  });

  it('counts the same reps as without the expiry', () => {
    // A pause longer than the pair gap between two reps: the first is
    // cancelled at the gap and the second alone never opens a set.
    const vals = signal(175, [
      hold(175, 1000),
      ...rep(90),
      hold(175, 2600),
      ...rep(90),
      hold(175, 300),
      ...rep(90),
      hold(175, 300),
      ...rep(90),
    ]);
    const { log } = runP(vals, sure);
    const reps = log.reduce((n, x) => n + x.reps, 0);
    expect(reps).toBe(3);
  });
});
