import { describe, expect, it } from '@jest/globals';
import type { PoseFrame } from '@gfe/core';
import {
  BT601_FULL,
  BT709_LIMITED,
  disagreement,
  ffmpegLine,
  report,
  toRgba,
  toRgbaApp,
  type StatsLine,
} from '../frameStats';

/** A 2×2 yuv420p frame with one chroma sample. */
const frame = (y: number[], u: number, v: number) =>
  new Uint8Array([...y, u, v]);

const px = (rgba: Uint8Array) => Array.from(rgba.subarray(0, 3));

describe('reference conversions', () => {
  const one = (yv: number, u = 128, v = 128) => ({
    y: new Uint8Array([yv, yv, yv, yv]),
    u: new Uint8Array([u]),
    v: new Uint8Array([v]),
  });

  it("the app's formula maps limited range: 16 → black, 235 → 254 (fixed point), below 16 → black", () => {
    const a = one(16);
    expect(px(toRgbaApp(a.y, a.u, a.v, 2, 2))).toEqual([0, 0, 0]);
    const b = one(235);
    expect(px(toRgbaApp(b.y, b.u, b.v, 2, 2))).toEqual([254, 254, 254]);
    const c = one(10);
    expect(px(toRgbaApp(c.y, c.u, c.v, 2, 2))).toEqual([0, 0, 0]);
  });

  it('full range keeps levels under 16; limited BT.709 agrees with the app on gray', () => {
    const c = one(10);
    expect(px(toRgba(c.y, c.u, c.v, 2, 2, BT601_FULL))).toEqual([10, 10, 10]);
    const g = one(126);
    const app = px(toRgbaApp(g.y, g.u, g.v, 2, 2));
    const b709 = px(toRgba(g.y, g.u, g.v, 2, 2, BT709_LIMITED));
    for (let k = 0; k < 3; k++)
      expect(Math.abs(app[k]! - b709[k]!)).toBeLessThanOrEqual(1);
  });

  it('the matrices differ on colour: red chroma under BT.601 vs BT.709', () => {
    const r = one(81, 90, 240);
    const app = px(toRgbaApp(r.y, r.u, r.v, 2, 2));
    const b709 = px(toRgba(r.y, r.u, r.v, 2, 2, BT709_LIMITED));
    expect(app[0]).toBeGreaterThan(200);
    expect(Math.abs(app[1]! - b709[1]!)).toBeGreaterThan(10);
  });

  it('ffmpegLine reports the Y plane, chroma sums and three conversions', () => {
    const l = ffmpegLine(
      'x.mp4',
      0,
      33,
      2,
      2,
      frame([10, 20, 30, 40], 128, 128)
    );
    expect(l.leg).toBe('ffmpeg');
    expect(l.y).toMatchObject({ n: 4, sum: 100, u16: 1 });
    expect(l.uv).toEqual([128, 128, 1]);
    expect(l.rgb.n).toBe(4);
    expect(l.rgb601full!.sum[0]).toBe(100);
    expect(l.rgb709).toBeDefined();
  });
});

const lm = (on: boolean, swap = false): PoseFrame['lm'] =>
  Array.from({ length: 33 }, (_, j) => {
    if (!on) return { x: 0, y: 0, v: 0 };
    // Left joints (odd index) at x 0.3, right (even) at x 0.7; swapped flips.
    const left = j % 2 === 1;
    return { x: left !== swap ? 0.3 : 0.7, y: 0.5, v: 0.9 };
  });
const pf = (t: number, on: boolean, swap = false): PoseFrame =>
  ({ t, lm: lm(on, swap) }) as PoseFrame;

describe('disagreement (clip ranking)', () => {
  it('counts frames seen by one detector only and left/right swaps', () => {
    const app = [
      pf(0, true),
      pf(33, false),
      pf(66, true),
      pf(99, true),
      pf(500, true),
    ];
    const web = [pf(1, true), pf(34, true), pf(67, false), pf(100, true, true)];
    const d = disagreement('c', app, web);
    expect(d.frames).toBe(4); // t 500 has no web frame within 5 ms
    expect(d.onlyWeb).toBe(1);
    expect(d.onlyApp).toBe(1);
    expect(d.swaps).toBe(1);
    expect(d.share).toBeCloseTo(3 / 4);
  });
});

describe('report', () => {
  const f = ffmpegLine(
    'a.dark.mp4',
    0,
    0,
    2,
    2,
    frame([10, 20, 30, 40], 128, 128)
  );
  const android: StatsLine = {
    ...f,
    leg: 'android',
    open: 3,
    rgb601full: undefined,
    rgb709: undefined,
  };
  const androidOther: StatsLine = { ...android, open: 2, i: 5 };
  const web: StatsLine = {
    file: 'a.dark.mp4',
    leg: 'web',
    i: 0,
    t: 0,
    w: 2,
    h: 2,
    rgb: f.rgb601full!,
  };

  it('checks Android against the reference frame by frame and finds the closest browser conversion', () => {
    const md = report([
      f,
      android,
      { ...android, i: 1 },
      androidOther,
      web,
      {
        file: 'a.dark.mp4',
        leg: 'meta',
        i: -1,
        t: -1,
        w: 0,
        h: 0,
        rgb: f.rgb,
        meta: { width: 2, height: 2, pix_fmt: 'yuv420p', color_range: 'pc' },
      },
    ]);
    // The longest open (3: frames 0 and 1) is used; frame 0 matches exactly.
    expect(md).toContain('| a.dark.mp4 | 1/1 | 1/1 |');
    // web equals the full-range conversion: distance 0.00 there.
    expect(md).toMatch(
      /\| a\.dark\.mp4 \| 1\/1 \| 1\/1 \| [0-9.]+ \/ [0-9.]+ \| 0\.00 \/ 0\.00 \|/
    );
    expect(md).toContain('range pc');
    expect(md).toContain('| a.dark.mp4 | android (bitmap vào MediaPipe) | 2 |');
  });
});
