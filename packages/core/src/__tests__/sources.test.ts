/**
 * Joints per pose source (R09, QC-R08 "Bổ sung" mục 5): an exercise is
 * adapted to the source, blocked with a reason, or has rules turned off;
 * never run silently wrong.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { APPLE_VISION_MISSING } from '../appleVision';
import { checkExerciseDef } from '../checkExercise';
import { ExerciseEngine } from '../engine';
import type { ExerciseDef } from '../exercise';
import { AngleMeter } from '../measures';
import { LM, type PoseFrame } from '../pose';
import {
  ExerciseBlockedError,
  refAvailable,
  refIndices,
  SOURCE_JOINTS,
  sourceSupport,
} from '../sources';
import { renderSequence, sideBody, toLandmarks } from '../synth';

const ROOT = path.resolve(__dirname, '../../../..');
const def = (id: string): ExerciseDef =>
  JSON.parse(
    readFileSync(path.join(ROOT, `content/exercises/${id}.json`), 'utf8')
  );

/** Hides what Apple Vision never reports, like the eval profile. */
const asVision = (f: PoseFrame): PoseFrame => ({
  ...f,
  src: 'apple-vision',
  lm: f.lm.map((p, i) =>
    APPLE_VISION_MISSING.includes(i) ? { x: 0, y: 0, v: 0 } : p
  ),
});

describe('joints per source', () => {
  it('MediaPipe and ML Kit have 33 points, Apple Vision 17', () => {
    expect(SOURCE_JOINTS.mediapipe.size).toBe(33);
    expect(SOURCE_JOINTS.mlkit.size).toBe(33);
    expect(SOURCE_JOINTS['apple-vision'].size).toBe(17);
    expect(SOURCE_JOINTS['apple-vision'].has(LM.LEFT_HEEL)).toBe(false);
  });

  it('resolves sided, named and midpoint refs', () => {
    expect(refIndices('knee')).toEqual([LM.LEFT_KNEE, LM.RIGHT_KNEE]);
    expect(refIndices('left_foot_index')).toEqual([LM.LEFT_FOOT_INDEX]);
    expect(refIndices('mid_hip')).toEqual([LM.LEFT_HIP, LM.RIGHT_HIP]);
    expect(refIndices('nonsense')).toEqual([]);
    expect(refAvailable('foot_index', 'apple-vision')).toBe(false);
    expect(refAvailable('mid_ankle', 'apple-vision')).toBe(true);
    expect(refAvailable('foot_index', 'mlkit')).toBe(true);
    expect(refAvailable('nonsense', 'mediapipe')).toBe(false);
  });
});

describe('sourceSupport', () => {
  it('runs every exercise as written on MediaPipe and ML Kit', () => {
    for (const id of ['squat', 'pushup', 'plank', 'calf-raise', 'lunge']) {
      for (const src of ['mediapipe', 'mlkit'] as const) {
        const s = sourceSupport(def(id), src);
        expect(s.status).toBe('ok');
        expect(s.def).toEqual(def(id));
      }
    }
  });

  it('plank on Apple Vision uses the ankle fallback with its offset', () => {
    const s = sourceSupport(def('plank'), 'apple-vision');
    expect(s.status).toBe('degraded');
    expect(s.substitutions).toEqual([
      expect.objectContaining({
        angle: 'kneeClearance',
        replace: { foot_index: 'ankle' },
        offset: 0.08,
      }),
    ]);
    const k = s.def!.angles.find((a) => a.id === 'kneeClearance')!;
    expect(k.points).toEqual(['knee', 'elbow', 'wrist', 'ankle']);
    expect(k.valueOffset).toBe(0.08);
    expect(s.disabledRules).toEqual([]);
  });

  it('squat on Apple Vision turns heelsLifting off and still counts', () => {
    const s = sourceSupport(def('squat'), 'apple-vision');
    expect(s.status).toBe('degraded');
    expect(s.disabledRules.map((r) => r.id)).toEqual(['squat.heelsLifting']);
    expect(s.def!.formRules.some((r) => r.id === 'squat.heelsLifting')).toBe(
      false
    );
    expect(s.def!.counter).toEqual(def('squat').counter);
  });

  it('calf-raise on Apple Vision is blocked with the missing joints', () => {
    const s = sourceSupport(def('calf-raise'), 'apple-vision');
    expect(s.status).toBe('blocked');
    expect(s.def).toBeNull();
    expect(s.missing).toContain('foot_index');
    expect(s.blockedBy.length).toBeGreaterThan(0);
  });

  it('a fallback that cannot be met leaves the measure unmeasurable', () => {
    const d = def('plank');
    const bad: ExerciseDef = {
      ...d,
      angles: d.angles.map((a) =>
        a.id === 'kneeClearance'
          ? {
              ...a,
              fallback: {
                replace: { foot_index: 'heel' },
                reason: 'test only, heel is missing too',
              },
            }
          : a
      ),
    };
    const s = sourceSupport(bad, 'apple-vision');
    expect(s.status).toBe('blocked');
    expect(s.blockedBy.join(' ')).toMatch(/kneeClearance/);
  });

  it('drops a counter signal on a missing measure, blocks if none is left', () => {
    const d = def('squat');
    const withToe: ExerciseDef = {
      ...d,
      angles: [
        ...d.angles,
        {
          id: 'toeTilt',
          kind: 'tilt',
          points: ['ankle', 'foot_index'],
          reference: 'horizontal',
        },
      ],
      counter: {
        ...d.counter!,
        signals: {
          ...d.counter!.signals,
          front: [
            { measure: 'toeTilt', direction: 'increase', minAmplitude: 5 },
          ],
        },
      },
    };
    const s = sourceSupport(withToe, 'apple-vision');
    expect(s.droppedSignals).toEqual(['front:toeTilt']);
    expect(s.droppedViews).toEqual(['front']);
    expect(s.def!.camera.altViews ?? []).not.toContain('front');
    const only: ExerciseDef = {
      ...withToe,
      counter: {
        ...withToe.counter!,
        signals: { side: withToe.counter!.signals.front! },
      },
    };
    expect(sourceSupport(only, 'apple-vision').status).toBe('blocked');
  });
});

describe('fallback geometry (plank kneeClearance)', () => {
  it('ankle + offset reads close to the toe measure on a straight plank', () => {
    // Side-view plank on the toes: ankle above the floor by the foot.
    const body = sideBody({
      facing: 1,
      ankle: { x: 0.8, y: 0.8 },
      shin: -75,
      thigh: -75,
      torso: -75,
      // On the toes: the foot points down to the floor from the ankle.
      foot: 160,
      wristTarget: { x: 0.3, y: 0.86 },
    });
    const aspect = 720 / 1280;
    const lm = toLandmarks(body, { aspect, noise: 0, rand: () => 0 } as never);
    const plank = def('plank');
    const toe = new AngleMeter(plank.angles, 0.3).measure(lm, aspect);
    const av = sourceSupport(plank, 'apple-vision').def!;
    const ank = new AngleMeter(av.angles, 0.3).measure(
      asVision({
        t: 0,
        lm,
        src: 'mediapipe',
        width: 720,
        height: 1280,
        mirrored: false,
      }).lm,
      aspect
    );
    expect(Number.isFinite(toe.kneeClearance!)).toBe(true);
    expect(Number.isFinite(ank.kneeClearance!)).toBe(true);
    // Same side of the 0.055 knee-down threshold, within a few hundredths.
    expect(Math.abs(toe.kneeClearance! - ank.kneeClearance!)).toBeLessThan(
      0.05
    );
  });
});

describe('ExerciseEngine and the source', () => {
  it('throws ExerciseBlockedError for a blocked exercise', () => {
    expect(
      () => new ExerciseEngine(def('calf-raise'), { source: 'apple-vision' })
    ).toThrow(ExerciseBlockedError);
  });

  it('exposes the support and runs the adapted definition', () => {
    const e = new ExerciseEngine(def('squat'), { source: 'apple-vision' });
    expect(e.support.status).toBe('degraded');
    expect(e.def.formRules.some((r) => r.id === 'squat.heelsLifting')).toBe(
      false
    );
  });

  it('refuses a frame from a source it was not adapted to', () => {
    const frames = renderSequence(
      () =>
        sideBody({
          facing: 1,
          ankle: { x: 0.5, y: 0.9 },
          shin: 0,
          thigh: 0,
          torso: 0,
        }),
      200,
      { visibility: 0.95 } as never
    );
    const e = new ExerciseEngine(def('squat'));
    expect(() => e.process(asVision(frames[0]!))).toThrow(
      /pass options.source/
    );
    // An exercise that is the same on both sources accepts the frame.
    const p = new ExerciseEngine(def('pushup'));
    expect(() => p.process(asVision(frames[0]!))).not.toThrow();
  });
});

describe('checkExerciseDef on fallbacks', () => {
  it('rejects a fallback on a point the measure does not use', () => {
    const d = def('plank');
    const bad: ExerciseDef = {
      ...d,
      angles: d.angles.map((a) =>
        a.id === 'kneeClearance'
          ? {
              ...a,
              fallback: {
                replace: { heel: 'ankle' },
                reason: 'test only, wrong point here',
              },
            }
          : a
      ),
    };
    expect(checkExerciseDef(bad).join(' ')).toMatch(/not one of its points/);
    expect(checkExerciseDef(d)).toEqual([]);
  });
});
