import { describe, expect, it } from '@jest/globals';
import { checkExerciseDef } from '../checkExercise';
import type { AngleDef, FormRule } from '../exercise';
import { FaultTracker, faultMinDurationMs, isSideSpecific } from '../formRules';
import { AngleMeter, poolSides, STEEP_POWER } from '../measures';
import type { Landmark } from '../pose';
import { frontBody, toLandmarks } from '../synth';
import { squatDef } from './helpers';

const ASPECT = 9 / 16;

/** Mirrors left/right labels of every MediaPipe pair (a whole-body swap). */
function swapLabels(lm: readonly Landmark[]): Landmark[] {
  const out = lm.slice();
  const pairs: Array<[number, number]> = [
    [1, 4],
    [2, 5],
    [3, 6],
    [7, 8],
    [9, 10],
    [11, 12],
    [13, 14],
    [15, 16],
    [17, 18],
    [19, 20],
    [21, 22],
    [23, 24],
    [25, 26],
    [27, 28],
    [29, 30],
    [31, 32],
  ];
  for (const [l, r] of pairs) {
    out[l] = lm[r]!;
    out[r] = lm[l]!;
  }
  return out;
}

describe('poolSides', () => {
  it('is symmetric for every method', () => {
    for (const m of ['weighted', 'steep', 'pick'] as const) {
      for (const [l, vl, r, vr] of [
        [100, 0.9, 140, 0.6],
        [80, 0.5, 80, 0.5],
        [120, 0.2, 60, 0.95],
      ] as const) {
        expect(poolSides(l, vl, r, vr, m)).toBeCloseTo(
          poolSides(r, vr, l, vl, m),
          9
        );
      }
    }
  });

  it('weights as the ADR says', () => {
    expect(poolSides(100, 0.9, 140, 0.6, 'weighted')).toBeCloseTo(
      (0.9 * 100 + 0.6 * 140) / 1.5,
      9
    );
    const wl = 0.9 ** STEEP_POWER;
    const wr = 0.6 ** STEEP_POWER;
    expect(poolSides(100, 0.9, 140, 0.6, 'steep')).toBeCloseTo(
      (wl * 100 + wr * 140) / (wl + wr),
      9
    );
    expect(poolSides(100, 0.9, 140, 0.6, 'pick')).toBe(100);
    expect(poolSides(100, 0.6, 140, 0.6, 'pick')).toBe(120);
  });

  it('uses the other side when one is not measurable', () => {
    expect(poolSides(Number.NaN, 0.9, 140, 0.6, 'weighted')).toBe(140);
    expect(poolSides(100, 0.9, Number.NaN, 0, 'pick')).toBe(100);
    expect(poolSides(Number.NaN, 0, Number.NaN, 0, 'steep')).toBeNaN();
  });
});

describe('AngleMeter side "sym"', () => {
  it('is unchanged by a whole-body left/right swap; best is not', () => {
    const body = frontBody({
      hip: { x: 0.28, y: 0.5 },
      leftArmRaise: 90,
      rightArmRaise: 30,
    });
    const lm = toLandmarks(body, { aspect: ASPECT });
    // Make the right side a little clearer so `best` picks it first.
    const clear = lm.map((p, i) =>
      p && [12, 14, 16, 24].includes(i) ? { ...p, v: 0.99 } : p
    );
    const pts: [string, string, string] = ['hip', 'shoulder', 'wrist'];
    const defs: AngleDef[] = [
      { id: 'best', points: pts },
      { id: 'w', points: pts, side: 'sym', pool: 'weighted' },
      { id: 's', points: pts, side: 'sym', pool: 'steep' },
      { id: 'p', points: pts, side: 'sym', pool: 'pick' },
    ];
    const meter = new AngleMeter(defs, 0.3);
    const a = meter.measure(clear, ASPECT);
    const b = meter.measure(swapLabels(clear), ASPECT);
    for (const id of ['w', 's', 'p']) expect(b[id]).toBeCloseTo(a[id]!, 9);
    // `best` keeps the side it chose: after the swap it reads the other arm.
    expect(Math.abs(b.best! - a.best!)).toBeGreaterThan(40);
  });
});

describe('checkExerciseDef and sym', () => {
  it('refuses pool without sym, and sym on sided joints', () => {
    const base = squatDef();
    const bad = squatDef({
      angles: [
        ...base.angles,
        { id: 'p1', points: ['hip', 'knee', 'ankle'], pool: 'pick' },
        {
          id: 'p2',
          points: ['left_hip', 'left_knee', 'left_ankle'],
          side: 'sym',
        },
      ],
    });
    const errs = checkExerciseDef(bad);
    expect(errs.some((e) => e.includes('p1: pool needs side "sym"'))).toBe(
      true
    );
    expect(
      errs.some((e) => e.includes('p2: side "sym" needs sideless joints'))
    ).toBe(true);
    const good = squatDef({
      angles: [
        ...base.angles,
        {
          id: 'p3',
          points: ['hip', 'knee', 'ankle'],
          side: 'sym',
          pool: 'weighted',
        },
      ],
    });
    expect(checkExerciseDef(good)).toEqual([]);
  });
});

describe('side-specific fault duration (ADR-0018)', () => {
  const angles = new Map<string, AngleDef>([
    ['torso', { id: 'torso', points: ['shoulder', 'hip', 'knee'] }],
    ['knee', { id: 'knee', points: ['hip', 'knee', 'ankle'], side: 'sym' }],
    ['lk', { id: 'lk', points: ['left_hip', 'left_knee', 'left_ankle'] }],
  ]);
  const base = {
    severity: 'warn' as const,
    cueConcept: 'FORM_FAULT',
  };
  const line: FormRule = {
    ...base,
    id: 'line',
    type: 'lineDeviation',
    points: ['shoulder', 'hip', 'ankle'],
    maxDeg: 10,
  };
  const onBest: FormRule = {
    ...base,
    id: 'best',
    type: 'angleRange',
    angle: 'torso',
    min: 0,
    max: 90,
  };
  const onSym: FormRule = { ...onBest, id: 'sym', angle: 'knee' };
  const onLeft: FormRule = { ...onBest, id: 'left', angle: 'lk' };

  it('marks rules read on one chosen side only', () => {
    expect(isSideSpecific(line, angles)).toBe(true);
    expect(isSideSpecific(onBest, angles)).toBe(true);
    expect(isSideSpecific(onSym, angles)).toBe(false);
    expect(isSideSpecific(onLeft, angles)).toBe(false);
  });

  it('raises the minimum duration to the swap episode, never lowers it', () => {
    expect(faultMinDurationMs(line, angles, 500)).toBe(500);
    expect(faultMinDurationMs(onSym, angles, 500)).toBe(200);
    expect(
      faultMinDurationMs({ ...line, minDurationMs: 2000 }, angles, 500)
    ).toBe(2000);
  });

  it('a violation shorter than the swap episode does not start a fault', () => {
    const tr = new FaultTracker([line, onSym], angles, 500);
    const bad = new Map([
      ['line', { violating: true, value: 20 }],
      ['sym', { violating: true, value: 100 }],
    ]);
    expect(tr.update(bad, 0)).toEqual([]);
    const at300 = tr.update(bad, 300).map((o) => o.ruleId);
    expect(at300).toEqual(['sym']);
    expect(tr.update(bad, 499)).toEqual([]);
    expect(tr.update(bad, 500).map((o) => o.ruleId)).toEqual(['line']);
  });
});
