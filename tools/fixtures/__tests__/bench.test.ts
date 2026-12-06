import { describe, expect, it } from '@jest/globals';
import * as path from 'node:path';
import { benchClips } from '../bench';
import { loadDefs } from '../evalLib';
import { syntheticClips } from '../synthetic';

describe('bench:core', () => {
  it('times every frame of every evaluation run', () => {
    const defs = loadDefs(
      path.resolve(__dirname, '../../../content/exercises')
    );
    const clips = syntheticClips();
    const frames = clips.reduce(
      (s, c) => s + c.frames.length * c.labels.evaluate.length,
      0
    );
    const r = benchClips(clips, defs, 2);
    expect(r.frames).toBe(2 * frames);
    expect(r.p50Ms).toBeLessThanOrEqual(r.p95Ms);
    expect(r.p95Ms).toBeLessThanOrEqual(r.p99Ms);
    expect(r.p99Ms).toBeLessThanOrEqual(r.maxMs);
    expect(r.meanMs).toBeGreaterThan(0);
  });
});
