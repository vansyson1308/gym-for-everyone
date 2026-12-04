import { describe, expect, it } from '@jest/globals';
import {
  DETAILED_FACE_LANDMARKS,
  LANDMARK_COUNT,
  LM,
  isPoseFrame,
  validatePoseFrame,
  type PoseFrame,
} from '../index';

function makeFrame(overrides: Partial<PoseFrame> = {}): PoseFrame {
  return {
    t: 0,
    lm: Array.from({ length: LANDMARK_COUNT }, () => ({
      x: 0.5,
      y: 0.5,
      v: 1,
    })),
    src: 'mediapipe',
    width: 720,
    height: 1280,
    mirrored: false,
    ...overrides,
  };
}

describe('LM index table', () => {
  it('covers exactly 33 unique MediaPipe indices 0..32', () => {
    const values = Object.values(LM).sort((a, b) => a - b);
    expect(values).toHaveLength(LANDMARK_COUNT);
    expect(values).toEqual(Array.from({ length: LANDMARK_COUNT }, (_, i) => i));
  });

  it('keeps the nose but flags eyes, ears and mouth as detailed face points', () => {
    expect(DETAILED_FACE_LANDMARKS).not.toContain(LM.NOSE);
    expect(DETAILED_FACE_LANDMARKS).toHaveLength(10);
  });
});

describe('validatePoseFrame', () => {
  it('accepts a well-formed frame', () => {
    expect(validatePoseFrame(makeFrame())).toEqual([]);
    expect(isPoseFrame(makeFrame())).toBe(true);
  });

  it('rejects non-objects', () => {
    expect(isPoseFrame(null)).toBe(false);
    expect(isPoseFrame('frame')).toBe(false);
  });

  it('requires exactly 33 landmarks', () => {
    const frame = makeFrame({ lm: makeFrame().lm.slice(0, 19) });
    expect(validatePoseFrame(frame)).toContain(
      'lm must have 33 entries (got 19)'
    );
  });

  it('rejects visibility outside [0, 1] and non-finite coordinates', () => {
    const frame = makeFrame();
    frame.lm[3] = { x: Number.NaN, y: 0.2, v: 1.5 };
    const errors = validatePoseFrame(frame);
    expect(errors).toContain('lm[3] x/y must be finite numbers');
    expect(errors).toContain('lm[3].v must be within [0, 1]');
  });

  it('rejects unknown sources and bad dimensions', () => {
    const frame = { ...makeFrame(), src: 'webcam', width: 0 };
    const errors = validatePoseFrame(frame);
    expect(errors).toContain(
      'src must be one of mlkit | apple-vision | mediapipe'
    );
    expect(errors).toContain('width must be > 0');
  });

  it('checks the optional world array length', () => {
    const frame = makeFrame({ world: [{ x: 0, y: 0, z: 0 }] });
    expect(validatePoseFrame(frame)).toContain(
      'world must have 33 entries when present'
    );
  });
});
