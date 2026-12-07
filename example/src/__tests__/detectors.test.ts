import { describe, expect, it } from '@jest/globals';
import {
  applyDetector,
  availableDetectors,
  DEFAULT_DETECTOR,
  detectorConfig,
  DETECTOR_IDS,
  isDetectorId,
  nextDetector,
  poseModelOf,
  poseSourceOf,
  usableDetector,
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

  it('defaults to the first link of the ADR-0006 round 4 chain (mp-full GPU)', () => {
    expect(DEFAULT_DETECTOR).toBe('mp-full-gpu');
    expect(poseModelOf(DEFAULT_DETECTOR)).toBe('mpFull');
    expect(detectorConfig(DEFAULT_DETECTOR).mediaPipe).toEqual({
      delegate: 'gpu',
      converter: 'bulk',
    });
    expect(poseSourceOf(DEFAULT_DETECTOR)).toBe('mediapipe');
  });
});

describe('detectors of the running build (ADR-0007)', () => {
  it('offers MediaPipe full alone in the store APK (R10)', () => {
    const slim = availableDetectors(['mpFull']);
    expect(slim).toEqual(['mp-full', 'mp-full-gpu', 'mp-full-r07']);
    expect(slim).toContain(DEFAULT_DETECTOR);
    expect(nextDetector('mp-full-r07', slim)).toBe('mp-full');
  });

  it('offers every candidate in a -PgfeDetectors=all build', () => {
    expect(
      availableDetectors(['fast', 'accurate', 'mpLite', 'mpFull'])
    ).toEqual(DETECTOR_IDS);
  });

  it('never returns an empty list', () => {
    expect(availableDetectors([])).toEqual([DEFAULT_DETECTOR]);
  });

  it('runs the default when a setting names a candidate the build lacks', () => {
    const slim = availableDetectors(['mpFull']);
    // A setting saved by an earlier build that carried ML Kit or lite.
    expect(usableDetector('mlkit', slim)).toBe('mp-full-gpu');
    expect(usableDetector('mp-lite', slim)).toBe('mp-full-gpu');
    expect(usableDetector('mp-full', slim)).toBe('mp-full');
    expect(usableDetector('mlkit', DETECTOR_IDS)).toBe('mlkit');
  });
});
