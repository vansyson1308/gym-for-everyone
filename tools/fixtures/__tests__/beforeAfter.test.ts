import { describe, expect, it } from '@jest/globals';
import type { ClipResult } from '../evalLib';
import {
  beforeAfterMarkdown,
  beforeAfterRows,
  changedBytes,
  isRight,
} from '../beforeAfter';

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
    labelReps: 5,
    predReps: 5,
    predValidReps: 5,
    matchedReps: 5,
    falseReps: 0,
    missedReps: 0,
    timingErrorsMs: [],
    labelHoldMs: null,
    predHoldMs: null,
    faultHits: 0,
    faultMisses: 0,
    faultTruePos: 0,
    faultFalsePos: 0,
    ...o,
  }) as ClipResult;

describe('beforeAfter (R14 part A e)', () => {
  it('judges counts, negatives and holds', () => {
    expect(isRight(res({}))).toBe(true);
    expect(isRight(res({ predReps: 4 }))).toBe(false);
    expect(isRight(res({ kind: 'negative', labelReps: 0, predReps: 1 }))).toBe(
      false
    );
    expect(
      isRight(res({ mode: 'hold', labelHoldMs: 30000, predHoldMs: 28600 }))
    ).toBe(true);
    expect(
      isRight(res({ mode: 'hold', labelHoldMs: 30000, predHoldMs: 28400 }))
    ).toBe(false);
  });

  it('marks clips with a second table line and flags right to wrong', () => {
    const changed = changedBytes(
      '# x  a.mp4\naa  a.mp4\nbb  a.mp4\ncc  b.mp4\n'
    );
    expect([...changed]).toEqual(['a.mp4']);
    const rows = beforeAfterRows(
      [res({ clipId: 'a' }), res({ clipId: 'b', predReps: 3 })],
      [res({ clipId: 'a', predReps: 6 }), res({ clipId: 'b' })],
      changed
    );
    expect(
      rows.map((r) => [r.clipId, r.beforeRight, r.afterRight, r.bytesChanged])
    ).toEqual([
      ['a', true, false, true],
      ['b', false, true, false],
    ]);
    const md = beforeAfterMarkdown(rows);
    expect(md).toContain('Đúng → sai: 1; sai → đúng: 1');
    expect(md).toContain(
      '| a | squat | positive | có | 5 | 5 | 6 | **đúng → sai** | có |'
    );
  });
});
