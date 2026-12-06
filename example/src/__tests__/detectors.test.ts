import { describe, expect, it } from '@jest/globals';
import {
  DETECTOR_IDS,
  isDetectorId,
  nextDetector,
  poseModelOf,
  poseSourceOf,
} from '../detectors';

describe('detector candidates (ADR-0006)', () => {
  it('maps each candidate to a native model and a landmark source', () => {
    expect(DETECTOR_IDS.map(poseModelOf)).toEqual([
      'fast',
      'accurate',
      'mpLite',
      'mpFull',
    ]);
    expect(DETECTOR_IDS.map((d) => poseSourceOf(d))).toEqual([
      'mlkit',
      'mlkit',
      'mediapipe',
      'mediapipe',
    ]);
    expect(poseSourceOf('mp-full', 'ios')).toBe('apple-vision');
  });

  it('validates ids and cycles through them', () => {
    expect(isDetectorId('mp-lite')).toBe(true);
    expect(isDetectorId('mediapipe')).toBe(false);
    expect(isDetectorId(3)).toBe(false);
    expect(nextDetector('mlkit')).toBe('mlkit-accurate');
    expect(nextDetector('mp-full')).toBe('mlkit');
  });
});
