import { describe, expect, it } from '@jest/globals';
import * as path from 'node:path';
import { loadMuscles } from '../../content/validateContent';
import { APP_DETECTOR, loadClips, loadDefs } from '../evalLib';
import {
  checkReps,
  fadeAfterHold,
  quantile,
  steps,
  traceMuscles,
} from '../muscles';

const ROOT = path.resolve(__dirname, '../../..');
const defs = loadDefs(path.join(ROOT, 'content/exercises'));
const table = loadMuscles().exercises;
const load = (dir: string, id: string) =>
  loadClips(path.join(ROOT, 'fixtures', dir), APP_DETECTOR).find(
    (c) => c.id === id
  )!;

// A few clips for every run of the tests; `tools/fixtures/muscles.ts` scores
// all dev clips against the MV-2 thresholds in CI.
describe('muscle activation on dev clips (MV-2)', () => {
  it.each([
    ['squat', 'squat-mmfit-w05-s1'],
    ['lunge', 'lunge-mmfit-w19-s1'],
    ['situp', 'situp-mmfit-w05-s1'],
    // Elbows hidden from the camera: only the shoulder height is readable.
    ['pushup', 'pushup-mendeley-s016-bad-side'],
  ])(
    '%s: peaks from the bottom to mid-lift, and rests at the top',
    (ex, id) => {
      const tr = traceMuscles(defs.get(ex)!, table[ex]!, load(ex, id).frames);
      const reps = checkReps(id, tr);
      expect(reps.length).toBeGreaterThanOrEqual(10);
      expect(reps.filter((r) => !r.peakOk || !r.topOk)).toEqual([]);
      // The 15 fps clips have no neighbouring frames at 30 fps.
      const change = steps(tr);
      if (change.length > 0)
        expect(quantile(change, 0.99)).toBeLessThanOrEqual(0.1);
    }
  );

  it('stays under half strength while a person only bends and stretches', () => {
    const clip = load('_negative', 'neg-mmfit-w16-bend-stretch-down');
    const tr = traceMuscles(defs.get('squat')!, table.squat!, clip.frames);
    expect(Math.max(...tr.top)).toBeLessThanOrEqual(0.5);
  });

  it('lights a plank while it is held, and lets go within a second', () => {
    const clip = load('plank', 'plank-dvids-825280-b');
    const tr = traceMuscles(defs.get('plank')!, table.plank!, clip.frames);
    const strong = tr.top.filter((x) => x >= 0.6).length;
    expect(strong / tr.top.length).toBeGreaterThanOrEqual(0.9);
    const standing = load('squat', 'squat-mmfit-w05-s1').frames.slice(0, 60);
    for (const after of [null, standing])
      expect(
        fadeAfterHold(defs.get('plank')!, table.plank!, clip.frames, after)
      ).toBeLessThanOrEqual(1000);
  });
});
