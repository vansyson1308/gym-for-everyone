import { describe, expect, it } from '@jest/globals';
import { hasPerson, parseMailbox, smoothForDrawing } from '../mailbox';

const lm = (x: number, y: number, v = 0.9) => ({ x, y, z: 0, v });
const pose = (x: number, v = 0.9) => ({
  landmarks: [lm(x, 0.5, v), lm(x + 0.1, 0.6, v)],
  width: 480,
  height: 640,
  mirrored: false,
  inferenceMs: 21.5,
});

const base = {
  seq: 7,
  tFrame: 1000,
  tSensor: 123456.5,
  sensorClock: 'monotonic' as const,
  tDetected: 1030,
  arriveMs: 41.5,
  tStart: 1002,
  detections: 7,
  frames: 9,
  dropped: 2,
  format: '640x480 yuv-420-8-bit-full',
};

describe('parseMailbox', () => {
  it('round-trips what the worklet writes', () => {
    const raw = JSON.stringify({ ...base, pose: pose(0.2) });
    const r = parseMailbox(raw);
    expect(r).toEqual({ ...base, pose: pose(0.2), inferenceMs: 21.5 });
  });

  it('reads the latency split fields as null when absent (R10)', () => {
    const old: Record<string, unknown> = { ...base };
    delete old.arriveMs;
    delete old.tStart;
    const r = parseMailbox(JSON.stringify({ ...old, pose: null }));
    expect(r.arriveMs).toBeNull();
    expect(r.tStart).toBeNull();
  });

  it('reads a missing sensor time or an unknown clock as null (R09)', () => {
    const r = parseMailbox(
      JSON.stringify({ ...base, tSensor: null, sensorClock: 'x', pose: null })
    );
    expect(r.tSensor).toBeNull();
    expect(r.sensorClock).toBeNull();
  });

  it('keeps inferenceMs when the detector ran but found no person (MT-4)', () => {
    const r = parseMailbox(JSON.stringify({ ...base, pose: pose(0, 0) }));
    expect(r.pose).toBe(null);
    expect(r.inferenceMs).toBe(21.5);
    expect(hasPerson(pose(0, 0))).toBe(false);
    expect(hasPerson(pose(0.2))).toBe(true);
    expect(hasPerson(null)).toBe(false);
  });

  it('keeps "no person" as a null pose', () => {
    const none = parseMailbox(JSON.stringify({ ...base, pose: null }));
    expect(none.pose).toBe(null);
    // Detector failed or timed out: no time to report.
    expect(none.inferenceMs).toBe(null);
    // JSON.stringify drops undefined fields.
    expect(parseMailbox(JSON.stringify(base)).pose).toBe(null);
  });

  it('rejects malformed input instead of passing NaN to the TS core', () => {
    expect(() => parseMailbox('not json')).toThrow();
    expect(() =>
      parseMailbox(JSON.stringify({ ...base, tDetected: 'x', pose: null }))
    ).toThrow(/tDetected/);
    const bad = pose(0.2);
    (bad.landmarks[1] as { x: unknown }).x = null;
    expect(() => parseMailbox(JSON.stringify({ ...base, pose: bad }))).toThrow(
      /landmark 1\.x/
    );
    expect(() =>
      parseMailbox(JSON.stringify({ ...base, pose: { landmarks: 3 } }))
    ).toThrow(/landmarks/);
  });

  it('tolerates a missing format', () => {
    const raw = JSON.stringify({ ...base, format: undefined, pose: null });
    expect(parseMailbox(raw).format).toBe('');
  });
});

describe('smoothForDrawing', () => {
  it('clears the skeleton when no person is found', () => {
    expect(smoothForDrawing([lm(0.1, 0.1)], null)).toBe(null);
  });

  it('takes the first pose as is', () => {
    expect(smoothForDrawing(null, pose(0.2))).toEqual(pose(0.2).landmarks);
  });

  it('moves part of the way, more when the landmark is confident', () => {
    const prev = pose(0.2).landmarks;
    const sure = smoothForDrawing(prev, pose(0.4, 0.9))!;
    const unsure = smoothForDrawing(prev, pose(0.4, 0.1))!;
    expect(sure[0]!.x).toBeCloseTo(0.2 + 0.2 * 0.8);
    expect(unsure[0]!.x).toBeCloseTo(0.2 + 0.2 * 0.3);
  });

  it('does not blend from a landmark that was not visible', () => {
    const prev = [lm(0.9, 0.9, 0), lm(0.9, 0.9, 0)];
    expect(smoothForDrawing(prev, pose(0.2))).toEqual(pose(0.2).landmarks);
  });
});
