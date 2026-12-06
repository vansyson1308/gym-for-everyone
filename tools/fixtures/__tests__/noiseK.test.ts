import { describe, expect, it } from '@jest/globals';
import { chooseK, K_GRID, losoK, type SubjectScore } from '../noiseK';

const s = (exact: number, phantoms = 0, runs = 10): SubjectScore => ({
  exact,
  runs,
  phantoms,
  coreExact: exact,
  coreRuns: runs,
});

/** perK from rows: k -> { subject -> score } */
const table = (rows: Record<number, Record<string, SubjectScore>>) =>
  new Map(
    Object.entries(rows).map(([k, m]) => [
      Number(k),
      new Map(Object.entries(m)),
    ])
  );

describe('NOISE_K choice (R09)', () => {
  it('grid is fixed, ascending, and starts with the content-only case', () => {
    expect(K_GRID[0]).toBe(0);
    expect([...K_GRID]).toEqual([...K_GRID].sort((a, b) => a - b));
  });

  it('takes the largest k that loses no correct clip', () => {
    const perK = table({
      0: { a: s(9), b: s(8) },
      20: { a: s(9), b: s(8) },
      40: { a: s(9), b: s(8) },
      48: { a: s(8), b: s(8) },
    });
    expect(chooseK(perK)).toBe(40);
  });

  it('never takes a k with a phantom rep, however many clips it gets', () => {
    const perK = table({
      0: { a: s(10, 1), b: s(9) },
      12: { a: s(9), b: s(9) },
      24: { a: s(8), b: s(9) },
    });
    expect(chooseK(perK)).toBe(12);
    expect(chooseK(table({ 0: { a: s(9, 2) } }))).toBeNull();
  });

  it('leave-one-subject-out: chooses without the subject, scores on it', () => {
    const perK = table({
      0: { a: s(9), b: s(8) },
      40: { a: s(9), b: s(8) },
      48: { a: s(9), b: s(6) },
    });
    const { final, rows } = losoK(perK);
    expect(final).toBe(40);
    // Without b, 48 costs nothing on a: chosen, and b loses 2 at 48.
    const b = rows.find((r) => r.subject === 'b')!;
    expect(b.chosen).toBe(48);
    expect(b.held.exact).toBe(6);
    expect(b.heldAtFinal.exact).toBe(8);
    const a = rows.find((r) => r.subject === 'a')!;
    expect(a.chosen).toBe(40);
  });
});
