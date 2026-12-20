import { describe, expect, it } from '@jest/globals';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { LANDMARK_COUNT, type PoseFrame } from '@gfe/core';
import {
  frontBody,
  renderSequence,
  repProfile,
} from '../../../packages/core/src/synth';
import { loadClips, loadDefs } from '../evalLib';
import { hipTrace, hipTraceText, kneeMarkdown, runKneeClip } from '../kneeLib';

const ROOT = path.resolve(__dirname, '../../..');
const defs = loadDefs(path.join(ROOT, 'content/exercises'));

/** Front view: the hips drop 0.09 (≈ 22 % of the leg) four times. */
function frontSet(reps: number): PoseFrame[] {
  return renderSequence(
    (t) => {
      const k = repProfile(t, reps, 2400, 900, 1500);
      return frontBody({
        hip: { x: 0.28, y: 0.45 + 0.09 * k },
        thighDrop: 0.21 - 0.08 * k,
        kneeSpread: 0.06 - 0.02 * k,
      });
    },
    1500 + reps * 3300 + 2500,
    {},
    { noise: 0.001, seed: 3 }
  );
}

describe('knee demo analysis (ADR-0025)', () => {
  it('counts with the engine and prints why FPPA is withheld', () => {
    // Synthetic frames have no depth (z): the camera check cannot run.
    const r = runKneeClip(frontSet(4), defs.get('single-leg-squat')!);
    expect(r.reps).toBe(4);
    expect(r.engineView).toBe('front');
    expect(r.report!.reps).toHaveLength(4);
    expect(r.report!.frontal).toEqual({ yawDeg: null, refFrames: 0, ok: null });
    for (const x of r.report!.reps) {
      expect(x.fppa).toBeNull();
      expect(x.fppaWithheld).toBe('frontalUnknown');
      expect(x.flex).toBeNull();
    }
    const md = kneeMarkdown('clip-a', r);
    expect(md).toContain('Rep app đếm: **4**');
    expect(md.split('\n').filter((l) => /^\| \d+ \|/.test(l))).toHaveLength(4);
    expect(md).toContain('MDC 9,2°');
    expect(md).toContain('không kiểm tra được');
    expect(md).toContain(
      'FPPA chân trụ: — (Chưa kiểm tra được camera có thẳng trước mặt hay không nên không đo góc lệch gối)'
    );
    expect(md).toContain(
      'Gập gối chân trụ: — (góc nhìn trước không đo gập gối)'
    );
  });

  it('refuses an exercise without a knee report', () => {
    expect(() => runKneeClip(frontSet(1), defs.get('squat')!)).toThrow(
      'no kneeReport'
    );
  });

  it('samples the raw mid-hip trace at a fixed rate, null when unseen', () => {
    const frames = frontSet(1).slice(0, 61); // 0..2000 ms at 30 fps
    frames[30] = {
      ...frames[30]!,
      lm: Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, v: 0 })),
    };
    const tr = hipTrace(frames, 5);
    expect(tr.map((p) => p.t)).toEqual(
      Array.from({ length: 11 }, (_, i) => i * 200)
    );
    expect(tr[5]!.y).toBeNull(); // 1000 ms = frame 30
    expect(tr[0]!.y).toBeCloseTo(0.45, 2);
    const text = hipTraceText(tr).split('\n');
    expect(text[0]).toMatch(/^0\.0 0\.4\d{3}$/);
    expect(text[5]).toBe('1.0 nan');
  });

  it('leaves demo clips out of loadClips unless asked', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'knee-'));
    try {
      mkdirSync(path.join(dir, 'step-down'));
      const id = 'step-down-demo-1';
      writeFileSync(
        path.join(dir, 'step-down', `${id}.labels.json`),
        JSON.stringify({
          id,
          split: 'demo',
          evaluate: [{ exercise: 'step-down', kind: 'positive', reps: null }],
          method: 'x',
          labeledBy: 'x',
          reviewed: false,
        })
      );
      writeFileSync(
        path.join(dir, 'step-down', `${id}.landmarks.json`),
        JSON.stringify({ meta: { id }, frames: frontSet(1).slice(0, 3) })
      );
      expect(loadClips(dir)).toEqual([]);
      expect(loadClips(dir, undefined, { includeDemo: true })).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
