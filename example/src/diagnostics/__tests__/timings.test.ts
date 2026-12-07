import { describe, expect, it } from '@jest/globals';
import { mergeSteps, parseTimings, PerfSampler } from '../perf';

describe('native step timings (R08, ADR-0006 round 2)', () => {
  const json = JSON.stringify({
    camera: {
      delegate: 'gpu',
      fallback: null,
      steps: { copy: [1.2, 1.3], yuv: [8], infer: [20.5, 'x', null] },
    },
    replay: { delegate: null, fallback: null, steps: {} },
  });

  it('parses drainTimings() and drops non-numbers', () => {
    const t = parseTimings(json);
    expect(t.camera).toEqual({
      delegate: 'gpu',
      fallback: null,
      steps: { copy: [1.2, 1.3], yuv: [8], infer: [20.5] },
    });
    expect(t.replay?.steps).toEqual({});
  });

  it('never throws on a broken string (iOS returns "{}")', () => {
    expect(parseTimings('not json')).toEqual({});
    expect(parseTimings('{}')).toEqual({
      camera: undefined,
      replay: undefined,
    });
  });

  it('merges steps', () => {
    const into: Record<string, number[]> = { yuv: [1] };
    mergeSteps(into, { yuv: [2], rotate: [3] });
    expect(into).toEqual({ yuv: [1, 2], rotate: [3] });
  });

  it('puts steps, delegate and fallback in the next GFE_PERF sample', () => {
    const s = new PerfSampler('camera', undefined, 'mp-full-gpu');
    const c = { frames: 0, detections: 0, dropped: 0 };
    s.flush(0, c);
    s.addTimings(parseTimings(json).camera);
    s.addTimings({
      delegate: 'cpu',
      fallback: 'create: RuntimeException: no GPU',
      steps: { yuv: [9] },
    });
    s.result(500, 20, 3);
    const sample = s.flush(1000, { frames: 30, detections: 10, dropped: 0 });
    expect(sample?.detector).toBe('mp-full-gpu');
    expect(sample?.delegate).toBe('cpu');
    expect(sample?.fallback).toBe('create: RuntimeException: no GPU');
    expect(sample?.steps).toEqual({
      copy: [1.2, 1.3],
      yuv: [8, 9],
      infer: [20.5],
    });
    // Steps are per sample: the next one starts empty.
    s.result(1500, 20, 3);
    const next = s.flush(2000, { frames: 60, detections: 20, dropped: 0 });
    expect(next?.steps).toBeUndefined();
  });

  it('adds native counts, the latency split and the pipeline (R10 Part C)', () => {
    const s = new PerfSampler('camera', undefined, 'mp-full-gpu');
    s.setPipeline({ worker: true, fakeBusyMs: 60 });
    s.flush(0, { frames: 0, detections: 0, dropped: 0 });
    const t = parseTimings(
      '{"camera":{"delegate":"cpu","fallback":null,"steps":{"queue":[2.5]},"counts":{"replaced":4,"bad":"x"}},"replay":{}}'
    ).camera;
    expect(t?.counts).toEqual({ replaced: 4 });
    s.addTimings(t);
    s.addTimings({
      delegate: null,
      fallback: null,
      steps: {},
      counts: { replaced: 1 },
    });
    s.result(500, 20, 3, 120, {
      arrive: 40,
      wait: 1,
      call: 6,
      toJs: 9,
      core: 2,
    });
    s.result(600, 20, 3, 130, {
      arrive: null,
      wait: -1,
      call: 5.04,
      toJs: 8,
      core: 3,
    });
    const sample = s.flush(1000, { frames: 30, detections: 10, dropped: 0 });
    expect(sample?.counts).toEqual({ replaced: 5 });
    expect(sample?.split).toEqual({
      arrive: [40],
      wait: [1, 0],
      call: [6, 5],
      toJs: [9, 8],
      core: [2, 3],
    });
    expect(sample?.pipeline).toEqual({ worker: true, fakeBusyMs: 60 });
    const next = s.flush(2000, {
      frames: 60,
      detections: 20,
      dropped: 0,
      gapN: 30,
      gapSum: 1200,
      gapOver50: 3,
    });
    expect(next?.gaps).toEqual({ n: 30, mean: 40, over50: 3 });
    expect(next?.counts).toBeUndefined();
    expect(next?.split).toBeUndefined();
  });
});
