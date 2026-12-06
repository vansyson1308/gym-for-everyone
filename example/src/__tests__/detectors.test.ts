import { describe, expect, it } from '@jest/globals';
import {
  applyDetector,
  DEFAULT_DETECTOR,
  detectorConfig,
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
      'mpLite',
      'mpFull',
      'mpLite',
      'mpFull',
    ]);
    expect(DETECTOR_IDS.map((d) => poseSourceOf(d))).toEqual([
      'mlkit',
      'mlkit',
      'mediapipe',
      'mediapipe',
      'mediapipe',
      'mediapipe',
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
    expect(nextDetector('mp-full')).toBe('mp-lite-gpu');
    expect(nextDetector('mp-full-r07')).toBe('mlkit');
  });

  it('gives MediaPipe candidates a delegate and a converter (R08)', () => {
    expect(detectorConfig('mlkit').mediaPipe).toBeUndefined();
    expect(detectorConfig('mp-full').mediaPipe).toEqual({
      delegate: 'cpu',
      converter: 'bulk',
    });
    expect(detectorConfig('mp-lite-gpu').mediaPipe).toEqual({
      delegate: 'gpu',
      converter: 'bulk',
    });
    expect(detectorConfig('mp-full-r07').mediaPipe).toEqual({
      delegate: 'cpu',
      converter: 'perPixel',
    });
  });

  it('sets MediaPipe options before initialize, not for ML Kit', async () => {
    const calls: string[] = [];
    const native = {
      setMediaPipeOptions: (o: { delegate: string; converter: string }) => {
        calls.push(`opts ${o.delegate} ${o.converter}`);
      },
      initialize: async (m: string) => {
        calls.push(`init ${m}`);
      },
    };
    await applyDetector(native, 'mp-full-gpu');
    await applyDetector(native, 'mlkit');
    expect(calls).toEqual(['opts gpu bulk', 'init mpFull', 'init fast']);
  });

  it('defaults to the ADR-0006 choice (MediaPipe full)', () => {
    expect(DEFAULT_DETECTOR).toBe('mp-full');
    expect(poseModelOf(DEFAULT_DETECTOR)).toBe('mpFull');
    expect(poseSourceOf(DEFAULT_DETECTOR)).toBe('mediapipe');
  });
});
