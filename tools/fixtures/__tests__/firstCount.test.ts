import { describe, expect, it } from '@jest/globals';
import * as path from 'node:path';
import {
  loadDefs,
  predictWithEngine,
  repsDoneAtFirstCount,
  type ClipResult,
} from '../evalLib';
import {
  firstCountRows,
  HOLD_MS,
  median,
  noisyPositives,
  provisionalRun,
  withHold,
} from '../firstCount';
import { syntheticClips } from '../synthetic';

const ROOT = path.resolve(__dirname, '../../..');

const res = (o: Partial<ClipResult>): ClipResult =>
  ({
    clipId: 'c',
    split: 'dev',
    view: 'side',
    onSetup: true,
    exercise: 'squat',
    kind: 'positive',
    synthetic: false,
    mode: 'rep',
    labelReps: 10,
    predReps: 10,
    ...o,
  }) as ClipResult;

describe('set opening reports (R10, QC-R09 mục 2e)', () => {
  it('counts the reps finished when the first count shows', () => {
    const ends = [2000, 4000, 6000, 8000];
    // The set opens at the third rep's end: reps 1-3 show together.
    expect(repsDoneAtFirstCount(ends, 6000)).toBe(3);
    // Opened on the second rep, shown 50 ms later.
    expect(repsDoneAtFirstCount(ends, 4050)).toBe(2);
    expect(repsDoneAtFirstCount([], undefined)).toBeNull();
    expect(repsDoneAtFirstCount(ends, undefined)).toBeNull();
  });

  it('reads the first count from the engine: 3 deep reps open on the third', () => {
    const def = loadDefs(path.join(ROOT, 'content/exercises')).get('squat')!;
    const clip = syntheticClips().find(
      (c) =>
        c.labels.evaluate[0]?.exercise === 'squat' &&
        (c.labels.evaluate[0]?.reps ?? 0) >= 3
    )!;
    const p = predictWithEngine(clip, def);
    expect(p.firstShownAt).toBeDefined();
    const n = repsDoneAtFirstCount(p.repCycleEnds!, p.firstShownAt);
    // Before the noise is measured a cycle gives 0.8 (ADR-0010), so at
    // least two reps are done when the first count shows.
    expect(n).toBeGreaterThanOrEqual(2);
    expect(n).toBeLessThanOrEqual(p.reps);
  });

  it('gives median and worst per exercise of positive sets on setup', () => {
    const rows = firstCountRows([
      res({ clipId: 'a', repsBeforeFirstCount: 2 }),
      res({ clipId: 'b', repsBeforeFirstCount: 3 }),
      res({ clipId: 'c', repsBeforeFirstCount: 2 }),
      res({ clipId: 'd', repsBeforeFirstCount: null, predReps: 0 }),
      res({ clipId: 'e' }), // a hold, or no result
      res({ clipId: 'f', repsBeforeFirstCount: 9, onSetup: false }),
      res({ clipId: 'g', repsBeforeFirstCount: 9, kind: 'negative' }),
      res({ clipId: 'h', exercise: 'pushup', repsBeforeFirstCount: 4 }),
    ]);
    expect(rows).toEqual([
      {
        exercise: 'pushup',
        sets: 1,
        none: 0,
        median: 4,
        worst: 4,
        worstClip: 'h',
      },
      {
        exercise: 'squat',
        sets: 4,
        none: 1,
        median: 2,
        worst: 3,
        worstClip: 'b',
      },
    ]);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it('lists positive sets that switched to timer mode, per run', () => {
    const m = noisyPositives([
      [
        res({ clipId: 'a', timerModeAt: 5 }),
        res({ clipId: 'n', kind: 'negative', timerModeAt: 1 }),
      ],
      [res({ clipId: 'a', timerModeAt: 7 }), res({ clipId: 'b' })],
    ]);
    expect([...m]).toEqual([['a squat', 2]]);
  });

  it('prepends a noisy hold of the first frame (R11)', () => {
    const clip = syntheticClips().find(
      (c) => c.labels.evaluate[0]?.exercise === 'squat'
    )!;
    const out = withHold(clip.frames, HOLD_MS, 0.002, 1);
    const added = out.length - clip.frames.length;
    expect(added).toBeGreaterThan(0);
    expect(out[added]).toBe(clip.frames[0]);
    expect(clip.frames[0]!.t - out[0]!.t).toBeLessThanOrEqual(HOLD_MS);
    expect(out[0]!.lm[0]!.x).not.toBe(clip.frames[0]!.lm[0]!.x);
    expect(withHold(clip.frames, 0, 0.002, 1)).toEqual(clip.frames);
  });

  it('shows a provisional number at the first rep, before the set opens', () => {
    const def = loadDefs(path.join(ROOT, 'content/exercises')).get('squat')!;
    const clip = syntheticClips().find(
      (c) =>
        c.labels.evaluate[0]?.exercise === 'squat' &&
        (c.labels.evaluate[0]?.reps ?? 0) >= 3
    )!;
    const cold = provisionalRun(clip.frames, def, null)!;
    expect(cold.beforeShown).toBe(1);
    expect(cold.beforeDone!).toBeGreaterThanOrEqual(2);
    expect(cold.pendings).toBeGreaterThanOrEqual(1);
    const held = provisionalRun(
      withHold(clip.frames, HOLD_MS, 0.002, 1),
      def,
      clip.frames[0]!.t
    )!;
    expect(held.reps).toBe(cold.reps);
    expect(held.beforeShown).toBe(1);
  });
});
