import { describe, expect, it } from '@jest/globals';
import type { EngineEvent, Landmark, PoseFrame, RepRecord } from '@gfe/core';
import { g7Verdict } from '../degrade';
import { categorize, intervals, lostReps, type EngineRun } from '../lostReps';
import { g1Row, lumaThreshold, meanDistance } from '../webDetector';

/** A standing body: left joints at x 0.45, right at 0.55. */
function frame(t: number, dx = 0, v = 0.99): PoseFrame {
  const lm: Landmark[] = Array.from({ length: 33 }, (_, i) => ({
    x: (i % 2 === 1 ? 0.45 : 0.55) + dx,
    y: 0.1 + i * 0.02,
    z: 0,
    v,
  }));
  return { t, lm } as PoseFrame;
}

const rep = (startT: number, endT: number, index = 1) =>
  ({ index, startT, endT, countT: endT }) as RepRecord;

const run = (events: EngineEvent[], noisyAt: number | null = null) =>
  ({ events, reps: [], noisyAt }) as EngineRun;

const none = { frames: 10, noPerson: 0, swaps: 0 };

describe('G7 (QC-R11 mục 4)', () => {
  it('needs every degrade profile with 0 phantom reps', () => {
    const all = new Map([
      ['dark', 0],
      ['blur', 0],
      ['lowres', 0],
    ]);
    expect(g7Verdict(all).pass).toBe(true);
    expect(g7Verdict(new Map([...all, ['blur', 2]])).why).toEqual([
      'blur: 2 rep ảo',
    ]);
    expect(g7Verdict(new Map([['dark', 0]])).why).toEqual([
      'thiếu hồ sơ blur',
      'thiếu hồ sơ lowres',
    ]);
  });
});

describe('lost rep diagnosis (R12 part D)', () => {
  it('builds state intervals from on/off events', () => {
    const ev = [
      { type: 'POSTURE_OK', t: 500 },
      { type: 'POSTURE_LOST', t: 2000 },
      { type: 'POSTURE_OK', t: 2600 },
    ] as EngineEvent[];
    expect(intervals(ev, 'POSTURE_LOST', 'POSTURE_OK', true)).toEqual([
      [Number.NEGATIVE_INFINITY, 500],
      [2000, 2600],
    ]);
    expect(intervals(ev, 'POSE_LOST', 'POSE_FOUND', false)).toEqual([]);
  });

  it('matches reps one to one by overlap and returns the lost ones', () => {
    const clean = [rep(0, 1000, 1), rep(1200, 2200, 2), rep(2400, 3400, 3)];
    const deg = [rep(100, 1100), rep(2500, 3300), rep(5000, 6000)];
    const r = lostReps(clean, deg);
    expect(r.lost.map((x) => x.index)).toEqual([2]);
    expect(r.extra).toBe(1);
  });

  it('categorizes in the documented order', () => {
    const r = rep(1000, 2000);
    const ok = [{ type: 'POSTURE_OK', t: 0 }] as EngineEvent[];
    const rest = { type: 'PHASE', t: 0, phase: 'standing' } as EngineEvent;
    const peak = { type: 'PHASE', t: 1500, phase: 'bottom' } as EngineEvent;
    // Person lost wins over everything else.
    expect(
      categorize(
        r,
        run([...ok, { type: 'POSE_LOST', t: 1200 }]),
        none,
        'standing'
      )
    ).toBe('person');
    expect(
      categorize(r, run(ok), { frames: 10, noPerson: 1, swaps: 5 }, 'standing')
    ).toBe('person');
    expect(
      categorize(r, run(ok), { frames: 10, noPerson: 0, swaps: 1 }, 'standing')
    ).toBe('swap');
    expect(categorize(r, run(ok, 900), none, 'standing')).toBe('noisy');
    expect(
      categorize(r, run([{ type: 'POSTURE_OK', t: 1500 }]), none, 'standing')
    ).toBe('posture');
    expect(categorize(r, run([...ok, rest]), none, 'standing')).toBe(
      'amplitude'
    );
    expect(categorize(r, run([...ok, rest, peak]), none, 'standing')).toBe(
      'other'
    );
  });
});

describe('web detector report (R12 part D, MS-7)', () => {
  it('takes the midpoint when dark and clean separate', () => {
    const t = lumaThreshold([90, 100, 110, 120], [20, 25, 30, 35]);
    expect(t.rule).toBe('midpoint');
    expect(t.value).toBe(Math.round((t.darkP90 + t.cleanP10) / 2));
    expect(t.darkWarned).toBe(1);
    expect(t.cleanPassed).toBe(1);
  });

  it('takes the best balanced accuracy, lowest on ties, when they overlap', () => {
    const t = lumaThreshold([40, 90, 100, 110], [20, 30, 50, 60]);
    expect(t.rule).toBe('balanced');
    // t = 61 warns every dark clip and passes 3 of 4 clean ones: 0.875,
    // the best; 41 (dark 2/4, clean 3/4) is lower.
    expect(t.value).toBe(61);
    expect(t.darkWarned).toBe(1);
    expect(t.cleanPassed).toBe(0.75);
  });

  it('measures key-joint distance on frames paired within 5 ms', () => {
    const a = [frame(0), frame(33), frame(66)];
    const b = [frame(1, 0.01), frame(34, 0.01), frame(80, 0.5)];
    const d = meanDistance(a, b);
    expect(d.pairs).toBe(2);
    expect(d.mean).toBeCloseTo(0.01, 9);
    // Joints under v 0.5 on either side are left out.
    expect(meanDistance(a, [frame(0, 0.01, 0.3)]).pairs).toBe(0);
  });
});

describe('g1Row (web detector report)', () => {
  const score = {
    coreExact: 46,
    coreRuns: 48,
    coreLabelReps: 581,
    coreAbsError: 2,
    phantomReps: 0,
    phantomByClip: {},
    maxHoldErrorMs: 300,
    exercisesOver5pct: [],
    pushupTruePos: 17,
    pushupFalsePos: 0,
    coreMisses: {
      'squat-b': [14, 13] as [number, number],
      'pushup-a': [16, 15] as [number, number],
    },
  };

  it('names the miscounted core clips, sorted', () => {
    const row = g1Row('mp-web (sạch)', score);
    expect(row).toContain('| 46/48 | 2/581 | 0 | 0.3 s |');
    expect(row.endsWith('| pushup-a 16 → 15; squat-b 14 → 13 |')).toBe(true);
  });

  it('shows a dash when every core clip is right', () => {
    const row = g1Row('mp-full (sạch)', {
      ...score,
      coreExact: 48,
      coreMisses: {},
    });
    expect(row.endsWith('| — |')).toBe(true);
  });
});
