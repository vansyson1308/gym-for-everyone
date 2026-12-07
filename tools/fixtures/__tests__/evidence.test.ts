import { describe, expect, it } from '@jest/globals';
import type { ClipResult } from '../evalLib';
import {
  candidates,
  choose,
  CONDITIONS,
  loso,
  scoreBySubject,
  type Score,
} from '../evidence';

const S = (
  phantoms: number,
  coreExact: number,
  exact: number,
  runs = 10
): Score => ({ phantoms, coreExact, coreRuns: runs, exact, runs });

describe('evidence selection (R10, ADR-0010)', () => {
  it('lists 60 distinct candidates, safest first', () => {
    const c = candidates();
    expect(c).toHaveLength(60);
    expect(new Set(c.map((x) => x.id)).size).toBe(60);
    expect(c[0]!.id).toBe('θ2-k1-w1111-u0.5');
    expect(c.at(-1)!.id).toBe('θ1.5-k0-w1112-u1');
    // Higher threshold first, then k 1 before 0.
    expect(c.findIndex((x) => x.evidence.threshold === 1.75)).toBe(20);
    expect(c.findIndex((x) => x.noiseK === 0)).toBe(10);
  });

  it('runs σ 0 once and the design noise with 10 seeds, never G5 σ', () => {
    expect(CONDITIONS).toHaveLength(21);
    const sigmas = new Set(CONDITIONS.map((c) => c.sigma));
    expect([...sigmas].sort()).toEqual([0, 0.003, 0.005]);
    expect(sigmas.has(0.002) || sigmas.has(0.004)).toBe(false);
  });

  it('prefers fewer phantoms, then core exact, then all exact, then order', () => {
    const per: Array<[string, Record<string, Score>]> = [
      ['a', { x: S(2, 10, 10) }],
      ['b', { x: S(1, 5, 5) }],
      ['c', { x: S(1, 6, 6) }],
      ['d', { x: S(1, 6, 7) }],
      ['e', { x: S(1, 6, 7) }],
    ];
    expect(choose(per)).toBe('d');
  });

  it('leaves each subject out in turn and scores it with the others’ choice', () => {
    const per: Array<[string, Record<string, Score>]> = [
      // Safe everywhere but s2 is badly counted.
      ['safe', { s1: S(0, 8, 8), s2: S(0, 1, 1) }],
      // Phantoms only on s1.
      ['loose', { s1: S(3, 10, 10), s2: S(0, 10, 10) }],
    ];
    const { final, rows } = loso(per);
    expect(final).toBe('safe');
    const s1 = rows.find((r) => r.subject === 's1')!;
    // Without s1, "loose" has no phantom and counts better: chosen, and the
    // left-out s1 shows its 3 phantoms.
    expect(s1.chosen).toBe('loose');
    expect(s1.held.phantoms).toBe(3);
    const s2 = rows.find((r) => r.subject === 's2')!;
    expect(s2.chosen).toBe('safe');
    expect(s2.train).toEqual(S(0, 8, 8));
  });

  it('scores rep runs on setup and phantoms on every negative', () => {
    const r = (o: Partial<ClipResult>): ClipResult =>
      ({ synthetic: false, mode: 'rep', ...o }) as ClipResult;
    const m = scoreBySubject([
      r({
        clipId: 'squat-mendeley-s001-good-side',
        kind: 'positive',
        exercise: 'squat',
        onSetup: true,
        labelReps: 10,
        predReps: 10,
      }),
      r({
        clipId: 'squat-mendeley-s001-bad-side',
        kind: 'positive',
        exercise: 'squat',
        onSetup: false,
        labelReps: 10,
        predReps: 9,
      }),
      r({
        clipId: 'lateral-raise-mmfit-w05-s1',
        kind: 'positive',
        exercise: 'lateral-raise',
        onSetup: true,
        labelReps: 9,
        predReps: 8,
      }),
      r({
        clipId: 'neg-mmfit-w05-rest1',
        kind: 'negative',
        exercise: 'pushup',
        onSetup: false,
        labelReps: 0,
        predReps: 2,
      }),
      r({ clipId: 'squat-mendeley-s001-x', mode: 'hold' }),
    ]);
    expect(m['mendeley-s001']).toEqual({
      coreExact: 1,
      coreRuns: 1,
      exact: 1,
      runs: 1,
      phantoms: 0,
    });
    expect(m['mmfit-w05']).toEqual({
      coreExact: 0,
      coreRuns: 0,
      exact: 0,
      runs: 1,
      phantoms: 2,
    });
  });
});
