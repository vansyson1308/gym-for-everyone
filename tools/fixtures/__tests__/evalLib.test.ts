import { describe, expect, it } from '@jest/globals';
import * as path from 'node:path';
import {
  aggregate,
  evaluateAll,
  faultEpisodes,
  loadClips,
  loadDefs,
  matchReps,
  scoreFaults,
  toMarkdown,
  type ClipResult,
} from '../evalLib';
import { syntheticClips } from '../synthetic';

const ROOT = path.resolve(__dirname, '../../..');

describe('matchReps', () => {
  it('matches nearest detections within the tolerance, once each', () => {
    const m = matchReps([1000, 3000, 5000], [1100, 2950, 2990, 9000], 300);
    expect(m.matched).toBe(2);
    expect(m.errorsMs).toEqual([100, -10]);
  });

  it('matches nothing when there are no detections', () => {
    expect(matchReps([1000], [])).toEqual({ matched: 0, errorsMs: [] });
  });
});

describe('fault scoring', () => {
  it('groups detections of one rule into episodes', () => {
    const eps = faultEpisodes(
      [
        { t: 100, ruleId: 'a' },
        { t: 900, ruleId: 'a' },
        { t: 5000, ruleId: 'a' },
        { t: 950, ruleId: 'b' },
      ],
      1500
    );
    expect(eps).toEqual([
      { ruleId: 'a', fromMs: 100, toMs: 900 },
      { ruleId: 'b', fromMs: 950, toMs: 950 },
      { ruleId: 'a', fromMs: 5000, toMs: 5000 },
    ]);
  });

  it('counts hits, misses and false positives', () => {
    const labels = [
      { ruleId: 'a', fromMs: 1000, toMs: 2000 },
      { ruleId: 'b', fromMs: 1000, toMs: 2000 },
    ];
    const events = [
      { t: 1500, ruleId: 'a' },
      { t: 8000, ruleId: 'a' },
      { t: 1500, ruleId: 'c' },
    ];
    expect(scoreFaults(labels, events, true)).toEqual({
      faultHits: 1,
      faultMisses: 1,
      faultTruePos: 1,
      faultFalsePos: 2,
    });
    // Incompletely labelled clips cannot produce false positives.
    expect(scoreFaults(labels, events, false).faultFalsePos).toBe(0);
  });
});

describe('evaluation on fixtures', () => {
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const clips = [
    ...loadClips(path.join(ROOT, 'fixtures')),
    ...syntheticClips(),
  ];
  const results = evaluateAll(clips, defs);

  it('scores every labelled evaluation', () => {
    const expected = clips.reduce((s, c) => s + c.labels.evaluate.length, 0);
    expect(results).toHaveLength(expected);
  });

  it('gets the synthetic clips right (framework self-check)', () => {
    for (const r of results.filter((x) => x.synthetic)) {
      expect(r.missedReps).toBe(0);
      expect(r.falseReps).toBe(0);
      expect(r.faultMisses).toBe(0);
      expect(r.faultFalsePos).toBe(0);
      if (r.mode === 'hold') {
        expect(Math.abs(r.predHoldMs! - r.labelHoldMs!)).toBeLessThan(1000);
      }
    }
  });

  it('aggregates per exercise and renders a markdown table', () => {
    const rows = aggregate(results);
    expect(rows.map((r) => r.exercise)).toEqual(
      [...new Set(results.map((r) => r.exercise))].sort()
    );
    const md = toMarkdown(rows);
    expect(md.split('\n')).toHaveLength(rows.length + 2);
  });

  it('computes precision and recall from clip results', () => {
    const base: ClipResult = {
      clipId: 'x',
      exercise: 'e',
      kind: 'fault',
      synthetic: false,
      mode: 'rep',
      labelReps: 3,
      predReps: 4,
      predValidReps: 3,
      matchedReps: 3,
      falseReps: 1,
      missedReps: 0,
      timingErrorsMs: [100, -100],
      labelHoldMs: null,
      predHoldMs: null,
      faultHits: 1,
      faultMisses: 1,
      faultTruePos: 3,
      faultFalsePos: 1,
    };
    const [row] = aggregate([base]);
    expect(row!.faultPrecision).toBeCloseTo(0.75);
    expect(row!.faultRecall).toBeCloseTo(0.5);
    expect(row!.meanAbsTimingMs).toBe(100);
    expect(row!.meanAbsCountError).toBe(1);
  });
});
