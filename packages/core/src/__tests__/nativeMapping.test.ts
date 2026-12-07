/**
 * Native detectors must return landmarks in the order the TS core expects.
 * The Swift and Kotlin tables are parsed from source and compared with the
 * TypeScript tables, so the two platforms cannot drift apart silently.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  APPLE_VISION_JOINTS,
  APPLE_VISION_MISSING,
  APPLE_VISION_TO_MEDIAPIPE,
} from '../appleVision';
import { LANDMARK_COUNT, LM, poseFrameFromDetector } from '../pose';
import { validatePoseFrame } from '../validate';

const ROOT = path.resolve(__dirname, '../../../..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');

describe('Apple Vision mapping (ios/NitroPoseExercises.swift)', () => {
  const swift = read('ios/NitroPoseExercises.swift');
  const block = swift.slice(
    swift.indexOf('// BEGIN APPLE_VISION_TO_MEDIAPIPE'),
    swift.indexOf('// END APPLE_VISION_TO_MEDIAPIPE')
  );
  const entries = [...block.matchAll(/\(\.(\w+),\s*(\d+)\)/g)].map(
    (m) => [m[1]!, Number(m[2])] as const
  );

  it('has exactly the TypeScript table', () => {
    expect(entries.length).toBe(17);
    expect(Object.fromEntries(entries)).toEqual(APPLE_VISION_TO_MEDIAPIPE);
  });

  it('only uses real Vision joint names and leaves neck/root out', () => {
    for (const [joint] of entries) {
      expect(APPLE_VISION_JOINTS).toContain(joint);
    }
    expect(entries.map(([j]) => j)).not.toContain('neck');
    expect(entries.map(([j]) => j)).not.toContain('root');
    // Every target index is a valid, unique MediaPipe slot.
    const targets = entries.map(([, i]) => i);
    expect(new Set(targets).size).toBe(targets.length);
    expect(targets.every((i) => i >= 0 && i < LANDMARK_COUNT)).toBe(true);
  });

  it('maps by name: leftKnee → LEFT_KNEE and so on', () => {
    const toConst = (j: string) =>
      j.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase() as keyof typeof LM;
    for (const [joint, index] of entries) {
      expect(LM[toConst(joint)]).toBe(index);
    }
    expect(APPLE_VISION_MISSING).toContain(LM.LEFT_HEEL);
    expect(APPLE_VISION_MISSING).toContain(LM.LEFT_FOOT_INDEX);
  });
});

describe('ML Kit mapping (android MlKitPose.kt, -PgfeDetectors=all)', () => {
  const kt = read(
    'android/src/allDetectors/java/com/margelo/nitro/nitroposeexercises/MlKitPose.kt'
  );
  const entries = [...kt.matchAll(/PoseLandmark\.(\w+) to (\d+)/g)].map(
    (m) => [m[1]!, Number(m[2])] as const
  );

  it('maps all 33 ML Kit landmarks to the same MediaPipe index', () => {
    expect(entries).toHaveLength(33);
    for (const [name, index] of entries) {
      // ML Kit says LEFT_MOUTH, MediaPipe says MOUTH_LEFT.
      const mp = name.replace(/^(LEFT|RIGHT)_MOUTH$/, 'MOUTH_$1');
      expect(LM[mp as keyof typeof LM]).toBe(index);
    }
  });

  it('does not clamp coordinates (off-frame joints keep their position)', () => {
    expect(kt).not.toMatch(/coerceIn/);
  });
});

describe('poseFrameFromDetector', () => {
  const landmarks = Array.from({ length: 33 }, (_, i) => ({
    x: i / 40,
    y: 1.05, // just below the image: kept, not clamped
    z: -0.2,
    v: 0.9,
  }));

  it('builds a valid PoseFrame', () => {
    const frame = poseFrameFromDetector(
      { landmarks, width: 720, height: 1280, mirrored: true },
      1234,
      'mlkit'
    );
    expect(validatePoseFrame(frame)).toEqual([]);
    expect(frame.lm[5]).toEqual({ x: 5 / 40, y: 1.05, z: -0.2, v: 0.9 });
    expect(frame).toMatchObject({ t: 1234, mirrored: true, src: 'mlkit' });
  });

  it('pads short input, cleans bad values and drops Vision depth', () => {
    const bad = [
      { x: Number.NaN, y: 0.5, z: 0, v: 1 },
      { x: 0.5, y: 0.5, z: 0, v: 7 },
    ];
    const frame = poseFrameFromDetector(
      { landmarks: bad, width: 1080, height: 1920, mirrored: false },
      0,
      'apple-vision'
    );
    expect(frame.lm).toHaveLength(LANDMARK_COUNT);
    expect(frame.lm[0]).toEqual({ x: 0, y: 0, v: 0 });
    expect(frame.lm[1]).toEqual({ x: 0.5, y: 0.5, v: 1 });
    expect(frame.lm[32]!.v).toBe(0);
    expect(validatePoseFrame(frame)).toEqual([]);
  });
});
