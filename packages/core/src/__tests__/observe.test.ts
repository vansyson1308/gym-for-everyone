import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  aspectsOf,
  areaOf,
  capabilities,
  ObservationTracker,
  type ExerciseDef,
  type Landmark,
} from '..';
import { frontBody, sideBody, toLandmarks } from '../synth';

const SQUAT = JSON.parse(
  fs.readFileSync(
    path.resolve(__dirname, '../../../../content/exercises/squat.json'),
    'utf8'
  )
) as ExerciseDef;

const side = (dx = 0) =>
  toLandmarks(
    sideBody({
      ankle: { x: 0.28 + dx, y: 0.85 },
      facing: 1,
      shin: 25,
      thigh: -60,
      torso: 35,
    }),
    { mirrorFarSide: 0.3 }
  );
const front = () => toLandmarks(frontBody({ hip: { x: 0.28, y: 0.5 } }));
const FEET = [29, 30, 31, 32];
const hide = (lm: Landmark[], ids: readonly number[], v = 0.05) =>
  lm.map((p, i) => (ids.includes(i) ? { ...p, v } : p));

type Frame = { lm: Landmark[] | null; phase?: string; view?: 'side' | 'front' };
function watch(frames: (i: number) => Frame, n = 60, step = 33) {
  const o = new ObservationTracker(SQUAT);
  for (let i = 0; i <= n; i++) {
    const f = frames(i);
    o.update(
      i * step,
      f.lm,
      { phase: f.phase ?? 'down', view: f.view ?? 'side' },
      9 / 16
    );
  }
  return { o, all: o.observe(0, n * step) };
}
const stateOf = (r: ReturnType<typeof watch>['all'], id: string) =>
  r.aspects.find((a) => a.id === id)!;

describe('what the camera could see (SQ-3)', () => {
  it('lists the range of motion and every form rule, with their joints', () => {
    const a = aspectsOf(SQUAT);
    expect(a.map((x) => x.id)).toEqual([
      'rom',
      'squat.torsoLean',
      'squat.kneesCaving',
      'squat.heelsLifting',
    ]);
    expect(a[3]!.points).toEqual(
      expect.arrayContaining(['heel', 'foot_index'])
    );
    expect([areaOf('left_heel'), areaOf('mid_hip'), areaOf('nose')]).toEqual([
      'feet',
      'hips',
      'head',
    ]);
  });

  it('a body seen whole from the side can be judged; the front-only rule is set apart', () => {
    const { all } = watch(() => ({ lm: side() }));
    expect(all).toMatchObject({ assessable: true, reason: 'observable' });
    expect(stateOf(all, 'squat.kneesCaving').state).toBe('unsupportedView');
  });

  it('scenario 06: feet out of the picture give no heel verdict, and say so', () => {
    const low = watch(() => ({ lm: hide(side(), FEET) })).all;
    expect(stateOf(low, 'squat.heelsLifting')).toMatchObject({
      state: 'unobservable',
      missing: 'feet',
      share: 0,
    });
    // The depth is still seen: the rep counts, it just cannot be judged whole.
    expect(stateOf(low, 'rom').state).toBe('observable');
    expect(low).toMatchObject({ assessable: false, missing: 'feet' });
    // A detector may place unseen feet below the picture with confidence.
    const below = watch(() => ({
      lm: side().map((p, i) => (FEET.includes(i) ? { ...p, y: 1.08 } : p)),
    })).all;
    expect(below).toMatchObject({ assessable: false, missing: 'feet' });
  });

  it('scenario 07: from the front, the side-only measures are unsupported', () => {
    const { all } = watch(() => ({ lm: front(), view: 'front' }));
    expect(stateOf(all, 'squat.torsoLean').state).toBe('unsupportedView');
    expect(stateOf(all, 'squat.heelsLifting').state).toBe('unsupportedView');
    expect(stateOf(all, 'squat.kneesCaving').state).toBe('observable');
    // The knee angle is foreshortened from here: no verdict on the depth,
    // and nothing the coach comments on is left, so the rep is not judged.
    expect(stateOf(all, 'rom')).toMatchObject({
      state: 'unsupportedView',
      here: false,
    });
    expect(all).toMatchObject({
      assessable: false,
      reason: 'unsupportedView',
    });
  });

  it('a view estimate that wavers excuses the rules of neither view', () => {
    // Mostly side-on; for 40 % of the time the estimate says "front".
    const { all } = watch((i) => ({
      lm: side(),
      view: i % 5 < 2 ? 'front' : 'side',
    }));
    expect(stateOf(all, 'squat.torsoLean')).toMatchObject({
      here: true,
      state: 'unsupportedView',
    });
    expect(stateOf(all, 'squat.kneesCaving').here).toBe(false);
    expect(all).toMatchObject({
      assessable: false,
      reason: 'unsupportedView',
    });
    // One wrong frame in twenty changes nothing.
    const steady = watch((i) => ({
      lm: side(),
      view: i % 20 === 0 ? 'front' : 'side',
    })).all;
    expect(steady.assessable).toBe(true);
  });

  it('scenario 08: landmarks lost again and again are lost tracking, not a fault', () => {
    const { all } = watch((i) => ({ lm: i % 3 === 0 ? side() : null }));
    expect(all.assessable).toBe(false);
    expect(['trackingLost', 'recalibrating']).toContain(all.reason);
  });

  it('a few hidden frames do not matter, half of them do', () => {
    const some = watch((i) => ({
      lm: i % 10 === 0 ? hide(side(), FEET) : side(),
    })).all;
    expect(some.assessable).toBe(true);
    const half = watch((i) => ({
      lm: i % 2 === 0 ? hide(side(), FEET) : side(),
    })).all;
    expect(stateOf(half, 'squat.heelsLifting').state).toBe('partial');
  });

  it('only the phases a rule reads count for it', () => {
    // The trunk is hidden while standing up, where no rule looks at it.
    const { all } = watch((i) => ({
      lm: i < 30 ? side() : hide(side(), [11, 12]),
      phase: i < 30 ? 'down' : 'up',
    }));
    expect(stateOf(all, 'squat.torsoLean').state).toBe('observable');
  });

  it('scenario 17: a figure that jumps to another place is not one person moving', () => {
    const { o, all } = watch((i) => ({ lm: side(i < 30 ? 0 : 0.25) }), 45);
    expect(o.jumps).toBe(1);
    expect(all.assessable).toBe(false);
    expect(o.live()!.reason).toBe('recalibrating');
    // Ordinary movement, even at 5 frames a second, is not a jump.
    const slow = watch((i) => ({ lm: side(0.004 * i) }), 30, 200);
    expect(slow.o.jumps).toBe(0);
  });

  it('time nobody watched is not time seen', () => {
    const o = new ObservationTracker(SQUAT);
    const s = { phase: 'down', view: 'side' as const };
    for (const t of [0, 33, 66, 2000, 2033, 2066]) o.update(t, side(), s, 0.56);
    // Seen before and after: too few pictures, not a person who left.
    expect(o.observe(0, 2066)).toMatchObject({
      assessable: false,
      reason: 'tooSlow',
    });
  });

  it('live: nothing to say at first, then what is missing now', () => {
    const o = new ObservationTracker(SQUAT);
    const s = { phase: 'up', view: 'side' as const };
    o.update(0, side(), s, 0.56);
    expect(o.live()).toBeNull();
    for (let t = 33; t <= 3000; t += 33) o.update(t, hide(side(), FEET), s);
    expect(o.live()).toMatchObject({ assessable: false, missing: 'feet' });
    o.reset();
    expect(o.live()).toBeNull();
  });

  it('says which measures the coach may speak and which are on trial', () => {
    const c = Object.fromEntries(capabilities(SQUAT).map((x) => [x.id, x]));
    expect(c.rom).toEqual({
      id: 'rom',
      views: ['side'],
      spoken: true,
    });
    expect(c['squat.heelsLifting']).toMatchObject({
      views: ['side'],
      spoken: false,
    });
    expect(c['squat.kneesCaving']!.views).toEqual(['front']);
  });
});
