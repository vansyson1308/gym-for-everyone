import { describe, expect, it } from '@jest/globals';
import type { Landmark, PoseFrame } from '@gfe/core';
import { clusterDistance, dist, embed, K, p99, salient } from '../poseClass';

/** A pose with the hips at (0.5, 0.6) and the shoulders `lift` above. */
function frame(t: number, lift = 0.2, shift = 0, scale = 1): PoseFrame {
  const lm: Landmark[] = Array.from({ length: 33 }, (_, i) => ({
    x: 0.5 + shift + (i % 2 ? -0.05 : 0.05) * scale,
    y: 0.6 + (i < 23 ? -lift : (i - 22) * 0.05) * scale,
    z: 0,
    v: 0.99,
  }));
  return { t, lm, src: 'mediapipe', width: 1, height: 1, mirrored: false };
}

describe('whole-body pose classification (R11 4e)', () => {
  it('embeds poses independently of position and size', () => {
    const a = embed(frame(0))!;
    expect(a).toHaveLength(2 * 12 + 2 + 2 * 20);
    expect(dist(a, embed(frame(0, 0.2, 0.2, 1.5))!)).toBeCloseTo(0, 9);
    expect(dist(a, embed(frame(0, 0.05))!)).toBeGreaterThan(0.01);
    expect(embed({ ...frame(0), lm: [] })).toBeNull();
  });

  it('scores against the K nearest samples, skipping a clip', () => {
    const q = { e: embed(frame(0))!, m: embed(frame(0), true)! };
    const near = { clipId: 'a', subject: 's', ...q };
    const far = {
      clipId: 'b',
      subject: 's',
      e: embed(frame(0, 0.05))!,
      m: embed(frame(0, 0.05), true)!,
    };
    expect(clusterDistance(q, [near, far])).toBeCloseTo(
      dist(q.e, far.e) / 2,
      9
    );
    expect(clusterDistance(q, [near, far], 'b')).toBeCloseTo(0, 9);
    expect(clusterDistance(q, [near], 'a')).toBeNaN();
    expect(K).toBe(10);
  });

  it('takes the cycle start as top and the farthest frame as bottom', () => {
    const frames = [0.2, 0.15, 0.05, 0.15, 0.2].map((l, i) =>
      frame(i * 100, l)
    );
    const s = salient(frames, 0, 400)!;
    expect(dist(s.top.e, embed(frames[0]!)!)).toBeCloseTo(0, 9);
    expect(dist(s.bottom.e, embed(frames[2]!)!)).toBeCloseTo(0, 9);
    expect(salient(frames, 1000, 2000)).toBeNull();
    expect(p99([1, 2, 3])).toBeCloseTo(2.98, 9);
  });
});
