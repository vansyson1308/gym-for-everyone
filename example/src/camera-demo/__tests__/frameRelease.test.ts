import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';

/**
 * R10 regression (device-smoke on ce07bc7): worker mode disposed the frame
 * early and the `finally` block then read `frame.isValid`, a native getter on
 * a released frame: SIGSEGV in VisionCamera's async runner after ~40 s. The
 * worklet cannot run under Jest, so the source is checked.
 */
describe('camera frame worklet releases each frame once (R10)', () => {
  const src = readFileSync(
    path.join(__dirname, '..', 'SkeletonCameraView.tsx'),
    'utf8'
  );

  it('never reads frame.isValid (a getter that crashes after dispose)', () => {
    expect(src).not.toMatch(/frame\.isValid/);
  });

  it('marks the early worker-mode release before disposing', () => {
    expect(src).toMatch(/released = true;\s*\n\s*frame\.dispose\(\);/);
    expect(src).toMatch(/if \(!released\) frame\.dispose\(\);/);
  });

  it('calls no imported helper inside the async-runner worklet (R10)', () => {
    // Nested worklet = from `runAsync(() => {` to the end of onFrame.
    const start = src.indexOf('asyncRunner.runAsync(() => {');
    const end = src.indexOf('if (!accepted)', start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const inner = src.slice(start, end);
    for (const fn of ['frameTimestampMs', 'pickSensorClock', 'sensorAgeMs']) {
      expect(inner).not.toContain(`${fn}(`);
    }
  });
});
