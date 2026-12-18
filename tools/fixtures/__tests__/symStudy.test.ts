import { describe, expect, it } from '@jest/globals';
import * as path from 'node:path';
import { checkExerciseDef, type PoseFrame } from '@gfe/core';
import { loadDefs } from '../evalLib';
import type { G5Cell } from '../gatesReport';
import {
  g5Worse,
  leaveOnePersonOut,
  personOf,
  swapEpisodes,
  withNoiseRule,
  withPool,
  type Candidate,
} from '../symStudy';

const defs = loadDefs(path.resolve(__dirname, '../../../content/exercises'));

describe('withPool', () => {
  it('sets sym + pool on the scope only, trunk on midpoints, valid defs', () => {
    const d = withPool(defs, 'pick');
    const knee = d.get('squat')!.angles.find((a) => a.id === 'knee')!;
    expect(knee.side).toBe('sym');
    expect(knee.pool).toBe('pick');
    const torso = d.get('situp')!.angles.find((a) => a.id === 'torsoRise')!;
    expect(torso.points).toEqual(['mid_hip', 'mid_shoulder']);
    // Out of scope: unchanged objects.
    expect(d.get('lunge')).toBe(defs.get('lunge'));
    expect(d.get('squat')!.angles.find((a) => a.id === 'hip')!.side).toBe(
      defs.get('squat')!.angles.find((a) => a.id === 'hip')!.side
    );
    for (const id of ['squat', 'pushup', 'situp'])
      expect(checkExerciseDef(d.get(id)!)).toEqual([]);
  });

  it('best restores the R13 signal from any content', () => {
    const back = withPool(withPool(defs, 'steep'), 'best');
    for (const id of ['squat', 'pushup', 'situp']) {
      const a = back.get(id)!.angles;
      for (const x of a) {
        expect(x.side === 'sym').toBe(false);
        expect(x.points).not.toContain('mid_shoulder');
      }
    }
  });
});

describe('withNoiseRule', () => {
  it('leaves the committed content as it is (content follows the rule)', () => {
    const { defs: out, changes } = withNoiseRule(defs);
    expect(changes).toEqual([]);
    for (const id of ['squat', 'pushup', 'situp'])
      expect(out.get(id)).toBe(defs.get(id));
  });

  it('moves a signal back to the rule value and names the change', () => {
    const off = new Map(defs);
    const squat = JSON.parse(JSON.stringify(defs.get('squat')));
    const want = squat.counter.signals.side[0].minAmplitude;
    squat.counter.signals.side[0].minAmplitude = want + 10;
    off.set('squat', squat);
    const { defs: out, changes } = withNoiseRule(off);
    expect(changes).toEqual([`squat/side/knee ${want + 10} → ${want}`]);
    expect(out.get('squat')!.counter!.signals.side![0]!.minAmplitude).toBe(
      want
    );
  });
});

describe('leaveOnePersonOut', () => {
  const swaps = new Map<Candidate, Map<string, number>>([
    [
      'weighted',
      new Map([
        ['a', 5],
        ['b', 1],
        ['c', 1],
      ]),
    ],
    [
      'steep',
      new Map([
        ['a', 1],
        ['b', 2],
        ['c', 2],
      ]),
    ],
    [
      'pick',
      new Map([
        ['a', 1],
        ['b', 2],
        ['c', 2],
      ]),
    ],
  ]);

  it('chooses on the other persons, ties to the smaller number', () => {
    const r = leaveOnePersonOut(['weighted', 'steep', 'pick'], swaps);
    // Without a: weighted 2 < steep 4 → weighted (held 5). Without b:
    // weighted 6, steep 3 → steep (held 2). Without c: steep (held 2).
    expect(r.folds.map((f) => [f.person, f.chosen, f.held])).toEqual([
      ['a', 'weighted', 5],
      ['b', 'steep', 2],
      ['c', 'steep', 2],
    ]);
    expect(r.final).toBe('steep');
  });

  it('has no choice without eligible candidates', () => {
    const r = leaveOnePersonOut([], swaps);
    expect(r.final).toBeNull();
  });
});

describe('g5Worse', () => {
  const cell = (p10: number, ph: number): G5Cell => ({
    noise: 'σ 0,002',
    level: '15',
    cell: 'cam 30, L 60',
    coreP10: p10,
    phantomMax: ph,
    reportOnly: false,
  });
  it('flags lower p10 or more phantom reps only', () => {
    expect(g5Worse([cell(40, 0)], [cell(40, 0)])).toEqual([]);
    expect(g5Worse([cell(41, 0)], [cell(40, 1)])).toEqual([]);
    expect(g5Worse([cell(39, 0)], [cell(40, 0)])).toHaveLength(1);
    expect(g5Worse([cell(40, 2)], [cell(40, 1)])).toHaveLength(1);
  });
});

describe('swapEpisodes', () => {
  const frame = (t: number, swapped: boolean): PoseFrame => {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, v: 0.9 }));
    lm[11] = { x: swapped ? 0.6 : 0.4, y: 0.3, v: 0.9 };
    lm[12] = { x: swapped ? 0.4 : 0.6, y: 0.3, v: 0.9 };
    return { t, lm } as unknown as PoseFrame;
  };
  it('measures runs of swapped frames', () => {
    const clean = [0, 33, 66, 99, 132, 165].map((t) => frame(t, false));
    const deg = [0, 33, 66, 99, 132, 165].map((t, i) =>
      frame(t, i === 1 || i === 2 || i === 5)
    );
    expect(swapEpisodes(deg, clean)).toEqual([66, 33]);
  });
});

describe('personOf', () => {
  it('names the person of a clip', () => {
    expect(personOf('squat-mendeley-s003-bad-side')).toBe('mendeley-s003');
    expect(personOf('pushup-mmfit-w16-s2')).toBe('mmfit-w16');
  });
});
