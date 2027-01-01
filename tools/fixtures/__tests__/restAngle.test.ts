/** The limit that tells a plank on the knees from hips on the floor (R24). */
import { describe, expect, it } from '@jest/globals';
import * as path from 'node:path';
import { APP_DETECTOR, loadClips } from '../evalLib';
import {
  afterHold,
  byPerson,
  gap,
  goodHold,
  measure,
  plankDef,
  restRule,
  withLimit,
} from '../restAngle';

const def = plankDef();
const all = measure(def);
const people = (posture: Parameters<typeof byPerson>[1]) =>
  new Set(all.filter((m) => m.w.posture === posture).map((m) => m.w.person));

describe('restAngle', () => {
  it('measures as many people as QC-R23 asked for', () => {
    expect(people('knees').size).toBeGreaterThanOrEqual(5);
    expect(people('sunk').size).toBeGreaterThanOrEqual(5);
    expect(people('straight-arm').size).toBeGreaterThanOrEqual(3);
  });

  it('reads a bend below the line as positive, in both postures', () => {
    const middle = (posture: 'knees' | 'sunk') =>
      byPerson(all, posture)
        .filter((p) => p.toKnee.length > 0)
        .map((p) => p.toKnee.sort((a, b) => a - b)[p.toKnee.length >> 1]!);
    expect(Math.max(...middle('knees'))).toBeLessThan(0);
    expect(Math.min(...middle('sunk'))).toBeGreaterThan(8);
    const g = gap(all);
    expect(g.knees).toBeLessThan(g.sunk);
  });

  it('the limit in use: the app detector says the right thing on both sides', () => {
    const own = all.filter((m) => m.w.detector === APP_DETECTOR);
    const hold = goodHold();
    const wrong = (limit: number) =>
      own
        .filter((m) => m.w.posture === 'knees' || m.w.posture === 'sunk')
        .filter((m) => {
          const o = afterHold(withLimit(def, limit), hold, m.part);
          return m.w.posture === 'knees' ? o.sag : o.severeMs === null;
        })
        .map((m) => m.w.clip);
    expect(own.length).toBeGreaterThan(0);
    const inUse = restRule(def).restsAt!.straightDeg;
    expect(wrong(inUse)).toEqual([]);
    // The two ends of the range that works, so that a change is noticed.
    expect(wrong(7)).toEqual(['pushup/pushup-mmfit-w19-s2']);
    expect(wrong(11)).toEqual([]);
    expect(wrong(12)).toEqual(['plank/plank-dvids-840093-a']);
  });

  it('its clips are never scored', () => {
    const ids = loadClips(
      path.resolve(__dirname, '../../../fixtures'),
      undefined,
      { includeDemo: true }
    ).map((c) => c.labels.id);
    expect(ids.length).toBeGreaterThan(100);
    expect(ids.filter((id) => id.startsWith('prone-'))).toEqual([]);
  });
});
