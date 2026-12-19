/**
 * Pure helpers of the web demo (Node): the model pin matches the app's,
 * the page policy allows no other origin, and the preview data helpers.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { LANDMARK_COUNT, type PoseFrame } from '@gfe/core';
import { CSP } from '../lib/csp';
import { MODEL_PATH, MODEL_SHA256, MODEL_URL, WASM_PATH } from '../lib/model';
import { clipBox, decimate, freezeAt, toFrames } from '../lib/preview';

const ROOT = path.resolve(__dirname, '../../../..');

describe('model pin', () => {
  it('is the Android app model: same URL and sha256 (build.gradle, ASSET_LICENSES)', () => {
    const gradle = readFileSync(
      path.join(ROOT, 'android/build.gradle'),
      'utf8'
    );
    expect(gradle).toContain(MODEL_URL);
    expect(gradle).toContain(`sha256: "${MODEL_SHA256}"`);
    const licenses = readFileSync(
      path.join(ROOT, 'docs/ASSET_LICENSES.md'),
      'utf8'
    );
    expect(licenses).toContain(MODEL_SHA256);
  });

  it('loads model and wasm from relative (same-origin) paths', () => {
    expect(MODEL_PATH).not.toMatch(/^[a-z]+:|^\/\//i);
    expect(WASM_PATH).not.toMatch(/^[a-z]+:|^\/\//i);
  });
});

describe('content security policy', () => {
  const directives = new Map(
    CSP.split(';').map((d) => {
      const [k, ...v] = d.trim().split(/\s+/);
      return [k!, v] as const;
    })
  );
  it.each([
    'default-src',
    'script-src',
    'connect-src',
    'font-src',
    'style-src',
  ])('%s allows only the page itself', (k) => {
    const v = directives.get(k)!;
    expect(v).toContain("'self'");
    expect(
      v.filter((x) => x.includes(':') || x.includes('.') || x === '*')
    ).toEqual([]);
  });
  it('has no unsafe-inline or unsafe-eval (wasm compile only)', () => {
    expect(CSP).not.toContain('unsafe-inline');
    expect(CSP).not.toMatch(/'unsafe-eval'/);
  });
});

function frame(t: number, x: number, y: number): PoseFrame {
  const lm = Array.from({ length: LANDMARK_COUNT }, () => ({ x, y, v: 0.9 }));
  return { t, lm, src: 'mediapipe', width: 1280, height: 720, mirrored: false };
}

describe('decimate', () => {
  it('keeps at most fps frames per second on the clip clock', () => {
    const frames = Array.from({ length: 300 }, (_, i) =>
      frame((i * 1000) / 30, 0.5, 0.5)
    );
    const kept = decimate(frames, 5);
    expect(kept.length).toBe(50);
    for (let i = 1; i < kept.length; i++) {
      expect(kept[i]!.t - kept[i - 1]!.t).toBeGreaterThanOrEqual(199.9);
    }
  });
});

describe('freezeAt', () => {
  it('repeats the last pose from a clip time on, each frame at its own time', () => {
    const frames = Array.from({ length: 10 }, (_, i) =>
      frame(i * 100, i / 10, 0.5)
    );
    const out = freezeAt(frames, 450);
    expect(out.map((f) => f.t)).toEqual(frames.map((f) => f.t));
    expect(out.slice(0, 5)).toEqual(frames.slice(0, 5));
    for (const f of out.slice(5)) expect(f.lm[0]!.x).toBe(0.4);
    // The source frames are not changed.
    expect(frames[9]!.lm[0]!.x).toBe(0.9);
  });
});

describe('toFrames', () => {
  it('reads rows of t then x, y, v per landmark', () => {
    const row = [40];
    for (let i = 0; i < LANDMARK_COUNT; i++) row.push(i / 100, 0.5, 0.75);
    const [f] = toFrames({
      id: 'x',
      src: 'mediapipe',
      width: 640,
      height: 480,
      frames: [row],
    });
    expect(f!.t).toBe(40);
    expect(f!.lm[11]).toEqual({ x: 0.11, y: 0.5, v: 0.75 });
    expect(f!.width / f!.height).toBeCloseTo(4 / 3);
  });
});

describe('clipBox', () => {
  it('contains the body over the clip with margin, and ignores unseen joints', () => {
    const frames = [frame(0, 0.4, 0.3), frame(33, 0.6, 0.8)];
    frames[1]!.lm[20] = { x: 0.99, y: 0.01, v: 0.1 };
    const b = clipBox(frames)!;
    expect(b.x0).toBeLessThan(0.4);
    expect(b.x1).toBeGreaterThan(0.6);
    expect(b.y0).toBeLessThan(0.3);
    expect(b.y1).toBeGreaterThan(0.8);
    expect(b.x1).toBeLessThan(0.99);
  });
  it('is null without enough seen joints', () => {
    const f = frame(0, 0.5, 0.5);
    f.lm.forEach((p) => (p.v = 0));
    expect(clipBox([f])).toBeNull();
  });
});
