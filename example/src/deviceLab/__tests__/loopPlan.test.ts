import { describe, expect, it } from '@jest/globals';
import {
  DEFAULT_SEGMENT_SECONDS,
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

  it('names one file per segment', () => {
    expect(segmentFileName(0, 'mp-lite-gpu')).toBe('camera-1-mp-lite-gpu.json');
  });
});
