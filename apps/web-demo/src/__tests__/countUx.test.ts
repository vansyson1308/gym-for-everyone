/**
 * MVP checklist A3–A6 as a gate (R15-web, ADR-0020): on the dev clips a
 * person sees the count go up by one from the first rep, hears a count for
 * rep 1 and rep 2 at that very frame, and never sees it go down on a
 * positive clip. Same measurement as `yarn scan-count-ux`.
 */
import { describe, expect, it } from '@jest/globals';
import {
  scanNegatives,
  scanPositives,
  totals,
  type NegativeRow,
  type PositiveRow,
} from '../../scripts/scan-count-ux';

describe('count from the first rep on the dev clips (A3–A6)', () => {
  let pos: PositiveRow[] = [];
  let neg: NegativeRow[] = [];
  it('scans the dev clips (no holdout clip)', () => {
    pos = scanPositives();
    neg = scanNegatives();
    // 48 core positives in view and 24 negatives × 2 exercises at R15.
    expect(pos.length).toBeGreaterThanOrEqual(48);
    expect(neg.length).toBeGreaterThanOrEqual(48);
    for (const id of [...pos, ...neg].map((r) => r.id)) {
      expect(id).not.toMatch(/-mmfit-w(00|12|13)-/);
      const m = /-mendeley-(s\d{3})-/.exec(id);
      if (m)
        expect([
          's001',
          's002',
          's003',
          's004',
          's007',
          's010',
          's013',
          's016',
        ]).toContain(m[1]);
    }
  }, 300_000);

  it('A3: the shown number never steps by more than one', () => {
    expect(pos.filter((r) => r.bigSteps > 0).map((r) => r.id)).toEqual([]);
  });

  it('A4: a count line at the frame of the 1st and of the 2nd increase', () => {
    expect(pos.filter((r) => !r.line1 || !r.line2).map((r) => r.id)).toEqual(
      []
    );
    // And every later increase is counted aloud as well.
    expect(
      pos.filter((r) => r.saidIncreases !== r.increases).map((r) => r.id)
    ).toEqual([]);
  });

  it('A5: the shown number never goes down on a positive clip', () => {
    expect(pos.filter((r) => r.decreases > 0).map((r) => r.id)).toEqual([]);
  });

  it('counts each positive clip as the engine does (the summary is unchanged)', () => {
    // The shown number ends on the confirmed count: one increase per rep.
    for (const r of pos) expect(r.increases).toBe(r.finalCount);
  });

  it('ADR-0028: a spoken number taken back is corrected aloud, never on a set', () => {
    expect(pos.filter((r) => r.corrections > 0).map((r) => r.id)).toEqual([]);
    expect(neg.filter((r) => r.uncorrected > 0).map((r) => r.id)).toEqual([]);
  });

  it('A6: a negative clip never ends with a count in the summary', () => {
    expect(totals(pos, neg).a6SummaryNonZero).toBe(0);
    expect(neg.filter((r) => r.summaryCount !== 0).map((r) => r.id)).toEqual(
      []
    );
  });
});
