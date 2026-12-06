import { describe, expect, it } from '@jest/globals';
import {
  frameTimestampMs,
  monotonicT,
  pickSensorClock,
  sensorAgeMs,
} from '../sensorTime';

describe('sensor timestamps (R09)', () => {
  it('converts Android nanoseconds and iOS seconds to ms', () => {
    expect(frameTimestampMs(123_456_789_000, 'android')).toBeCloseTo(
      123456.789
    );
    expect(frameTimestampMs(5432.1, 'ios')).toBeCloseTo(5432100);
    expect(Number.isNaN(frameTimestampMs(0, 'android'))).toBe(true);
  });

  it('picks the clock whose now is just after the sensor time', () => {
    // CameraX source UNKNOWN: CLOCK_MONOTONIC; elapsedRealtime is ahead by
    // the time the phone slept.
    const now = { monotonicMs: 100_040, realtimeMs: 3_700_040 };
    expect(pickSensorClock(100_000, now)).toBe('monotonic');
    expect(pickSensorClock(3_700_000, now)).toBe('realtime');
    expect(pickSensorClock(50_000_000, now)).toBeNull();
    expect(sensorAgeMs(100_000, 'monotonic', now)).toBe(40);
    expect(sensorAgeMs(100_000, null, now)).toBeNull();
  });

  it('takes the closer clock when both fit (never slept: same base)', () => {
    const now = { monotonicMs: 1000, realtimeMs: 1003 };
    expect(pickSensorClock(990, now)).toBe('monotonic');
  });

  it('keeps engine time increasing', () => {
    expect(monotonicT(10, null)).toBe(10);
    expect(monotonicT(12, 10)).toBe(12);
    expect(monotonicT(10, 10)).toBe(11);
  });
});
