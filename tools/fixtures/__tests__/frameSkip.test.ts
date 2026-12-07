import { describe, expect, it } from '@jest/globals';
import * as path from 'node:path';
import {
  G6_LEVELS,
  pipelineFrames,
} from '../../../example/src/replay/frameSkip';
import { loadClips } from '../evalLib';
import { FPS_GRID, mulberry32, simulatePipeline } from '../simulate';

const ROOT = path.resolve(__dirname, '../../..');

function frameTimes(fps: number, n: number, wobble: number, seed: number) {
  const rng = mulberry32(seed);
  const out: number[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    out.push(Math.round(t));
    t += (1000 / fps) * (1 + (rng() * 2 - 1) * wobble);
  }
  return out;
}

describe('G6 frame selection (R10, ADR-0006 round 4)', () => {
  it('uses the 30 fps cells of the landmark simulation grid', () => {
    for (const [level, cell] of Object.entries(G6_LEVELS)) {
      expect(FPS_GRID[level]).toContainEqual(cell);
      expect(cell.cameraFps).toBe(30);
    }
  });

  it('picks the frames simulatePipeline keeps with jitter 0', () => {
    const cases = [
      frameTimes(30, 600, 0, 1),
      frameTimes(30, 600, 0.1, 2),
      frameTimes(25, 500, 0, 3),
      frameTimes(29.97, 500, 0.02, 4),
      frameTimes(60, 900, 0.05, 5),
    ];
    for (const times of cases) {
      const frames = times.map((t) => ({ t }));
      for (const cell of Object.values(G6_LEVELS)) {
        const sim = simulatePipeline(frames, cell, 7, 0);
        const idx = pipelineFrames(times, cell.cameraFps, cell.busyMs);
        expect(idx.map((i) => frames[i])).toEqual(sim);
      }
    }
  });

  it('matches on the times of real mp-full exports', () => {
    const clips = loadClips(path.join(ROOT, 'fixtures'), 'mp-full').slice(0, 8);
    expect(clips.length).toBeGreaterThan(0);
    for (const c of clips) {
      const times = c.frames.map((f) => f.t);
      for (const cell of Object.values(G6_LEVELS)) {
        const sim = simulatePipeline(c.frames, cell, 1, 0);
        const idx = pipelineFrames(times, cell.cameraFps, cell.busyMs);
        expect(idx.map((i) => c.frames[i])).toEqual(sim);
        // Busy L ms at a 30 fps camera: about 1000 / (L rounded up to frames).
        const span = times[times.length - 1]! - times[0]!;
        const rate = (idx.length - 1) / (span / 1000);
        const expected = 30 / Math.ceil(cell.busyMs / (1000 / 30));
        expect(rate).toBeGreaterThan(expected * 0.85);
        expect(rate).toBeLessThan(expected * 1.15);
      }
    }
  });

  it('rejects times that go back', () => {
    expect(() => pipelineFrames([0, 33, 20], 30, 78)).toThrow();
    expect(pipelineFrames([], 30, 78)).toEqual([]);
  });
});
