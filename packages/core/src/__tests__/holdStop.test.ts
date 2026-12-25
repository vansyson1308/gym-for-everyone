import { describe, expect, it } from '@jest/globals';
import type { ExerciseDef } from '../exercise';
import { clockUnseen, holdStop } from '../holdStop';
import type { Landmark } from '../pose';
import { sideBody, toLandmarks } from '../synth';
import { squatDef } from './helpers';

const ASPECT = 1280 / 720;
/** A hold with one condition on the line of the body. */
const DEF: ExerciseDef = {
  ...squatDef(),
  mode: 'hold',
  angles: [{ id: 'body', points: ['shoulder', 'hip', 'ankle'] }],
  phases: [{ id: 'hold', when: [{ angle: 'body', min: 145 }] }],
  formRules: [
    {
      id: 'sag',
      type: 'lineDeviation',
      points: ['shoulder', 'hip', 'ankle'],
      maxDeg: 25,
      severity: 'danger',
      cueConcept: 'x',
    },
  ],
  postureGate: {
    family: 'horizontalProne',
    minVisibility: 0.3,
    required: ['shoulder', 'hip', 'elbow'],
  },
};
const body = (hide: number[] = []): Landmark[] =>
  toLandmarks(
    sideBody({
      ankle: { x: 0.3, y: 0.7 },
      facing: 1,
      shin: 80,
      thigh: 80,
      torso: 80,
      upperArm: 180,
      forearm: 90,
    }),
    { aspect: ASPECT, mirrorFarSide: 0.5 }
  ).map((p, i) => (hide.includes(i) ? { ...p, v: 0.05 } : p));
const ANKLES = [27, 28, 29, 30, 31, 32];
const ELBOWS = [13, 14];

type Snap = Parameters<typeof holdStop>[2];
const stop = (lm: Landmark[] | null, over: Partial<Snap> = {}) =>
  holdStop(
    DEF,
    lm,
    {
      pose: 'ok',
      viewMismatch: null,
      angles: { body: 178 },
      activeFaults: [],
      ...over,
    } as Snap,
    ASPECT
  );

describe('why the clock of a hold stands still (R23)', () => {
  it('nobody, or the wrong side of them', () => {
    expect(stop(null)).toBe('person');
    expect(stop(body(), { pose: 'lost' })).toBe('person');
    expect(stop(body(), { viewMismatch: 'front' as never })).toBe('view');
  });

  it('a posture is wrong only when it was measured', () => {
    expect(stop(body(), { angles: { body: 120 } })).toBe('posture');
    expect(stop(body(), { activeFaults: ['sag'] })).toBe('posture');
    // Hips that sink look like a camera in front: the body comes first (R24).
    expect(
      stop(body(), { activeFaults: ['sag'], viewMismatch: 'front' as never })
    ).toBe('posture');
    // Not measured: the joint that was missing, never the person.
    expect(stop(body(ANKLES), { angles: {} })).toBe('ankles');
    expect(stop(body(ELBOWS))).toBe('arms');
    // A value kept from before the ankles went out proves nothing.
    expect(stop(body(ANKLES), { angles: { body: 120 } })).toBe('ankles');
  });

  it('nothing against it: the clock is about to go on', () => {
    expect(stop(body())).toBeNull();
    expect(clockUnseen(DEF, body())).toBeNull();
    expect(clockUnseen(DEF, body(ANKLES))).toBe('ankles');
    expect(clockUnseen({ ...DEF, mode: 'rep' }, body(ANKLES))).toBeNull();
  });
});
