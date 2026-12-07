import { describe, expect, it } from '@jest/globals';
import {
  DEFAULT_SEGMENT_SECONDS,
  MAX_FAKE_BUSY_MS,
  MAX_SEGMENT_SECONDS,
  parseLoopPlan,
  segmentFileName,
} from '../loopPlan';

describe('Test Lab camera loop plan (R08)', () => {
  it('defaults to one 5-minute segment on the app detector', () => {
    expect(parseLoopPlan(undefined, 'mp-full')).toEqual([
      { detector: 'mp-full', seconds: DEFAULT_SEGMENT_SECONDS },
    ]);
    expect(parseLoopPlan('broken', 'mlkit')).toEqual([
      { detector: 'mlkit', seconds: 300 },
    ]);
    expect(parseLoopPlan('{"camera": []}', 'mlkit')).toHaveLength(1);
  });

  it('keeps known detectors in order, caps and defaults seconds', () => {
    const plan = parseLoopPlan(
      JSON.stringify({
        camera: [
          { detector: 'mp-lite-gpu', seconds: 300 },
          { detector: 'nope', seconds: 60 },
          { detector: 'mlkit', seconds: 99999 },
          { detector: 'mp-full' },
        ],
      }),
      'mp-full'
    );
    expect(plan).toEqual([
      { detector: 'mp-lite-gpu', seconds: 300 },
      { detector: 'mlkit', seconds: MAX_SEGMENT_SECONDS },
      { detector: 'mp-full', seconds: DEFAULT_SEGMENT_SECONDS },
    ]);
  });

  it('reads the camera pipeline of a segment (R10 Part C)', () => {
    const plan = parseLoopPlan(
      JSON.stringify({
        camera: [
          { detector: 'mp-full', seconds: 60, worker: false, fakeBusyMs: 60 },
          { detector: 'mp-full', seconds: 60, worker: true, fakeBusyMs: 120.4 },
          { detector: 'mp-full', seconds: 60, fakeBusyMs: 5000 },
          { detector: 'mp-full', seconds: 60, worker: false },
          { detector: 'mp-full', seconds: 60, fakeBusyMs: -3 },
        ],
      }),
      'mp-full'
    );
    expect(plan.map((p) => p.pipeline)).toEqual([
      { worker: false, fakeBusyMs: 60 },
      { worker: true, fakeBusyMs: 120 },
      { worker: true, fakeBusyMs: MAX_FAKE_BUSY_MS },
      { worker: false, fakeBusyMs: 0 },
      undefined,
    ]);
  });

  it('names one file per segment', () => {
    expect(segmentFileName(0, 'mp-lite-gpu')).toBe('camera-1-mp-lite-gpu.json');
  });
});
