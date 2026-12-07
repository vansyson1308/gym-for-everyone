import { describe, expect, it } from '@jest/globals';
import * as path from 'node:path';
import {
  G6_LEVELS,
  pipelineFrames,
} from '../../../example/src/replay/frameSkip';
import { loadClips, loadDefs, readManifestViews, type Clip } from '../evalLib';
import { g6FMin, g6Level, g6Verdict } from '../g6';
import { runCondition, scoreRun, type RunScore } from '../gates';

const ROOT = path.resolve(__dirname, '../../..');

const run = (o: Partial<RunScore>): RunScore => ({
  coreExact: 46,
  coreRuns: 48,
  coreLabelReps: 400,
  coreAbsError: 2,
  phantomReps: 0,
  phantomByClip: {},
  maxHoldErrorMs: 500,
  exercisesOver5pct: [],
  pushupTruePos: 0,
  pushupFalsePos: 0,
  coreMisses: {},
  ...o,
});

describe('G6 scoring (R10, ADR-0006 round 4)', () => {
  const g1 = run({ coreExact: 46 });

  it('passes at G1 − 2 with no phantom and the hold within 1.5 s', () => {
    expect(g6Verdict(run({ coreExact: 44 }), g1).pass).toBe(true);
    expect(g6Verdict(run({ coreExact: 43 }), g1).why).toEqual(['lõi 43 < 44']);
    expect(g6Verdict(run({ phantomReps: 1 }), g1).why).toEqual(['1 rep ảo']);
    expect(g6Verdict(run({ maxHoldErrorMs: 1600 }), g1).why).toEqual([
      'giữ lệch 1.6 s',
    ]);
    expect(g6Verdict(run({ coreRuns: 40 }), g1).pass).toBe(false);
    expect(g6Verdict(null, g1).pass).toBe(false);
  });

  it('takes f_min where G2 and G6 both pass at that level and above', () => {
    const l = (level: string, g2: boolean, g6: boolean) => ({ level, g2, g6 });
    expect(
      g6FMin([l('15', true, true), l('10', true, true), l('7.5', true, false)])
    ).toBe('10');
    expect(
      g6FMin([l('15', true, true), l('10', false, true), l('7.5', true, true)])
    ).toBe('15');
    expect(g6FMin([l('15', false, true)])).toBeNull();
  });

  it('counts the same as the simulation when the detector saw the same landmarks', () => {
    const defs = loadDefs(path.join(ROOT, 'content/exercises'));
    const views = readManifestViews(
      path.join(ROOT, 'tools/fixtures/manifest.yaml')
    );
    const native = loadClips(path.join(ROOT, 'fixtures'), 'mp-full').filter(
      (c) =>
        c.labels.split === 'dev' &&
        /^(squat-mendeley-s001-good-side|pushup-mmfit-w05-s1|neg-mmfit-w19-rest1)$/.test(
          c.id
        )
    );
    expect(native).toHaveLength(3);
    const base = scoreRun(runCondition(native, defs, views, {}, 0));
    for (const [level, cell] of Object.entries(G6_LEVELS)) {
      // A "device" that saw exactly the frames the simulation keeps.
      const device: Clip[] = native.map((c) => ({
        ...c,
        frames: pipelineFrames(
          c.frames.map((f) => f.t),
          cell.cameraFps,
          cell.busyMs
        ).map((i) => c.frames[i]!),
      }));
      const r = g6Level(level, device, native, defs, views, base);
      expect(r.clips).toBe(3);
      expect(r.differ).toEqual([]);
      expect(r.device).toEqual(r.sim);
    }
  });
});
