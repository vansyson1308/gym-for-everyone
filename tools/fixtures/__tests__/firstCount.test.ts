import { describe, expect, it } from '@jest/globals';
import { repsBeforeFirstCount, type ClipResult } from '../evalLib';
import { firstCountRows, median, noisyPositives } from '../firstCount';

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
  it('counts labelled reps finished when the first count shows', () => {
    const labelled = [2000, 4000, 6000, 8000];
    // First count at the second rep's end: 2 reps done.
    expect(repsBeforeFirstCount(labelled, [4100, 6100])).toBe(2);
    // Labels are eye-marked: a rep end within 0.7 s after the count is done.
    expect(repsBeforeFirstCount(labelled, [3400])).toBe(2);
    expect(repsBeforeFirstCount(labelled, [3200])).toBe(1);
    expect(repsBeforeFirstCount(labelled, [])).toBeNull();
  });

  it('gives median and worst per exercise of positive sets on setup', () => {
    const rows = firstCountRows([
      res({ clipId: 'a', repsBeforeFirstCount: 2 }),
      res({ clipId: 'b', repsBeforeFirstCount: 3 }),
      res({ clipId: 'c', repsBeforeFirstCount: 2 }),
      res({ clipId: 'd', repsBeforeFirstCount: null, predReps: 0 }),
      res({ clipId: 'e' }), // no labelled rep times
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
});
