import { describe, expect, it } from '@jest/globals';
import {
  APPLE_VISION_MISSING,
  LANDMARK_COUNT,
  LM,
  type PoseFrame,
} from '@gfe/core';
import {
  addNoise,
  applyProfile,
  downsample,
  FPS_GRID,
  gaussian,
  mulberry32,
  p10,
  parseSeeds,
  simulatePipeline,
  subjectOf,
} from '../simulate';
import {
  fMin,
  g1Verdict,
  g2MinCoreP10,
  g6MinCore,
  leaveOneSubjectOut,
  scoreRun,
  seedVerdict,
  summarizeSeeds,
  type LevelResult,
  type RunScore,
} from '../gates';
import { parseSimArgs } from '../eval';
import type { ClipResult } from '../evalLib';

const frames = (n: number, fps: number): PoseFrame[] =>
  Array.from({ length: n }, (_, i) => ({
    t: (i * 1000) / fps,
    lm: Array.from({ length: LANDMARK_COUNT }, () => ({
      x: 0.5,
      y: 0.5,
      z: 0.1,
      v: 0.9,
    })),
    src: 'mediapipe' as const,
    width: 640,
    height: 480,
    mirrored: false,
  }));

const rateOf = (fs: readonly { t: number }[]) =>
  ((fs.length - 1) * 1000) / (fs[fs.length - 1]!.t - fs[0]!.t);

describe('mulberry32 / gaussian', () => {
  it('is deterministic per seed and uniform in [0, 1)', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const xs = Array.from({ length: 2000 }, () => a());
    expect(xs.slice(0, 5)).toEqual(Array.from({ length: 5 }, () => b()));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.03);
  });

  it('gives a standard normal', () => {
    const r = mulberry32(3);
    const xs = Array.from({ length: 20000 }, () => gaussian(r));
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    const sd = Math.sqrt(
      xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length
    );
    expect(Math.abs(mean)).toBeLessThan(0.03);
    expect(Math.abs(sd - 1)).toBeLessThan(0.03);
  });
});

describe('simulatePipeline (ADR-0006 round 3)', () => {
  const src = frames(301, 30); // 10 s at 30 fps

  it('without jitter gives camera/n detections for each busy time', () => {
    const at = (cameraFps: number, busyMs: number) =>
      rateOf(simulatePipeline(src, { cameraFps, busyMs }, 1, 0));
    expect(at(30, 0)).toBeCloseTo(30, 0);
    expect(at(30, 59)).toBeCloseTo(15, 0);
    expect(at(30, 78)).toBeCloseTo(10, 0);
    expect(at(30, 113)).toBeCloseTo(7.5, 0);
    expect(at(30, 187)).toBeCloseTo(5, 0);
    expect(at(15, 59)).toBeCloseTo(15, 0);
    expect(at(15, 78)).toBeCloseTo(7.5, 0);
    expect(at(15, 142)).toBeCloseTo(5, 0);
  });

  it('every grid cell lands on its level without jitter', () => {
    for (const [level, cells] of Object.entries(FPS_GRID)) {
      for (const cell of cells) {
        expect(rateOf(simulatePipeline(src, cell, 1, 0))).toBeCloseTo(
          Number(level),
          0
        );
      }
    }
  });

  it('keeps source frames in order, without duplicates or new poses', () => {
    const out = simulatePipeline(src, { cameraFps: 30, busyMs: 59 }, 4, 0.2);
    for (let i = 1; i < out.length; i++) {
      expect(out[i]!.t).toBeGreaterThan(out[i - 1]!.t);
    }
    expect(out.every((f) => src.includes(f))).toBe(true);
  });

  it('jitter spreads the rate between neighbouring levels, per seed', () => {
    const a = simulatePipeline(src, { cameraFps: 30, busyMs: 59 }, 1);
    const b = simulatePipeline(src, { cameraFps: 30, busyMs: 59 }, 1);
    const c = simulatePipeline(src, { cameraFps: 30, busyMs: 59 }, 2);
    expect(a.map((f) => f.t)).toEqual(b.map((f) => f.t));
    expect(a.map((f) => f.t)).not.toEqual(c.map((f) => f.t));
    const r = rateOf(a);
    expect(r).toBeGreaterThan(10);
    expect(r).toBeLessThanOrEqual(15.5);
  });

  it('never repeats a frame when the source is slower than the camera', () => {
    const slow = frames(151, 15);
    const out = simulatePipeline(slow, { cameraFps: 30, busyMs: 0 }, 1, 0);
    expect(new Set(out).size).toBe(out.length);
    expect(rateOf(out)).toBeCloseTo(15, 0);
  });

  it('rejects a bad cell', () => {
    expect(() =>
      simulatePipeline(src, { cameraFps: 0, busyMs: 10 }, 1)
    ).toThrow(/bad pipeline/);
  });
});

describe('addNoise', () => {
  const src = frames(4000, 30);

  it('is the identity at sigma 0', () => {
    expect(addNoise(src, { sigma: 0 }, 1)).toEqual(src);
  });

  it('adds seeded noise of the given sigma to x and y only', () => {
    const out = addNoise(src, { sigma: 0.004 }, 5);
    expect(addNoise(src, { sigma: 0.004 }, 5)).toEqual(out);
    const dx = out.map((f) => f.lm[0]!.x - 0.5);
    const sd = Math.sqrt(dx.reduce((s, x) => s + x * x, 0) / dx.length);
    expect(sd).toBeGreaterThan(0.0037);
    expect(sd).toBeLessThan(0.0043);
    expect(out[0]!.lm[0]!.z).toBe(0.1);
    expect(out[0]!.lm[0]!.v).toBe(0.9);
    // White noise: next-frame correlation near 0.
    let c = 0;
    for (let i = 1; i < dx.length; i++) c += dx[i]! * dx[i - 1]!;
    expect(Math.abs(c / (dx.length - 1) / (sd * sd))).toBeLessThan(0.1);
  });

  it('AR(1) keeps the marginal sigma with correlation rho', () => {
    const out = addNoise(src, { sigma: 0.004, rho: 0.8 }, 9);
    const dx = out.map((f) => f.lm[LM.LEFT_HIP]!.x - 0.5);
    const sd = Math.sqrt(dx.reduce((s, x) => s + x * x, 0) / dx.length);
    let c = 0;
    for (let i = 1; i < dx.length; i++) c += dx[i]! * dx[i - 1]!;
    expect(sd).toBeGreaterThan(0.0034);
    expect(sd).toBeLessThan(0.0046);
    expect(c / (dx.length - 1) / (sd * sd)).toBeGreaterThan(0.7);
  });

  it('leaves unseen joints alone', () => {
    const f = frames(3, 30);
    f[1]!.lm[3] = { x: 0, y: 0, v: 0 };
    expect(addNoise(f, { sigma: 0.01 }, 1)[1]!.lm[3]).toEqual({
      x: 0,
      y: 0,
      v: 0,
    });
  });
});

describe('applyProfile', () => {
  it('apple-vision hides the joints Vision lacks and drops z', () => {
    const out = applyProfile(frames(2, 30), 'apple-vision');
    expect(out[0]!.src).toBe('apple-vision');
    for (const i of APPLE_VISION_MISSING) expect(out[0]!.lm[i]!.v).toBe(0);
    expect(out[0]!.lm[LM.LEFT_ANKLE]).toEqual({ x: 0.5, y: 0.5, v: 0.9 });
    expect(APPLE_VISION_MISSING).toContain(LM.LEFT_FOOT_INDEX);
    expect(APPLE_VISION_MISSING).toContain(LM.RIGHT_HEEL);
  });

  it('mediapipe is the identity', () => {
    const f = frames(2, 30);
    expect(applyProfile(f, 'mediapipe')).toEqual(f);
  });
});

describe('seed statistics and helpers', () => {
  it('p10 of 10 seeds is the second lowest', () => {
    expect(p10([44, 41, 43, 43, 44, 42, 44, 44, 43, 44])).toBe(42);
    expect(p10([5])).toBe(5);
  });

  it('parses seed lists', () => {
    expect(parseSeeds('1-10')).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(parseSeeds('2,5-6')).toEqual([2, 5, 6]);
    expect(() => parseSeeds('3-1')).toThrow();
    expect(() => parseSeeds('x')).toThrow();
  });

  it('finds the subject in a clip id', () => {
    expect(subjectOf('squat-mendeley-s016-bad-side')).toBe('mendeley-s016');
    expect(subjectOf('neg-mmfit-w16-rest1')).toBe('mmfit-w16');
    expect(subjectOf('plank-dvids-825280-b')).toBe('dvids-825280');
    expect(subjectOf('situp-wmc-nesnad-a')).toBe('wmc-nesnad');
    expect(subjectOf('standing-still')).toBe('standing-still');
  });
});

const result = (o: Partial<ClipResult>): ClipResult => ({
  clipId: 'squat-mendeley-s001-good-side',
  split: 'dev',
  view: 'side',
  onSetup: true,
  exercise: 'squat',
  kind: 'positive',
  synthetic: false,
  mode: 'rep',
  labelReps: 10,
  predReps: 10,
  predValidReps: 10,
  matchedReps: 10,
  falseReps: 0,
  missedReps: 0,
  timingErrorsMs: [],
  labelHoldMs: null,
  predHoldMs: null,
  faultHits: 0,
  faultMisses: 0,
  faultTruePos: 0,
  faultFalsePos: 0,
  ...o,
});

describe('scoreRun and verdicts', () => {
  const run = scoreRun([
    result({}),
    result({
      clipId: 'pushup-mendeley-s002-bad-side',
      exercise: 'pushup',
      predReps: 9,
      faultTruePos: 3,
      faultFalsePos: 1,
    }),
    result({
      clipId: 'lunge-mmfit-w05-s1',
      exercise: 'lunge',
      labelReps: 20,
      predReps: 18,
    }),
    result({
      clipId: 'neg-mmfit-w16-rest1',
      exercise: 'squat',
      kind: 'negative',
      labelReps: 0,
      predReps: 2,
    }),
    result({
      clipId: 'plank-dvids-825280-b',
      exercise: 'plank',
      mode: 'hold',
      labelReps: null,
      labelHoldMs: 20000,
      predHoldMs: 18000,
    }),
    result({
      clipId: 'squat-mendeley-s003-good-side',
      onSetup: false,
      predReps: 3,
    }),
  ]);

  it('scores only the core group as core', () => {
    expect(run.coreExact).toBe(1);
    expect(run.coreRuns).toBe(2);
    expect(run.coreAbsError).toBe(1);
    expect(run.coreMisses).toEqual({
      'pushup-mendeley-s002-bad-side': [10, 9],
    });
    expect(run.phantomReps).toBe(2);
    expect(run.phantomByClip).toEqual({ 'neg-mmfit-w16-rest1:squat': 2 });
    expect(run.maxHoldErrorMs).toBe(2000);
    expect(run.exercisesOver5pct).toEqual(['lunge', 'pushup']);
    expect(run.pushupTruePos).toBe(3);
  });

  it('G1 lists every reason', () => {
    const v = g1Verdict(run);
    expect(v.pass).toBe(false);
    expect(v.why.join(' ')).toMatch(/rep ảo/);
    expect(v.why.join(' ')).toMatch(/giữ lệch 2.0 s/);
  });

  const seeds = (exact: number[], phantom = 0): RunScore[] =>
    exact.map((e, i) => ({
      ...run,
      coreExact: e,
      coreRuns: 48,
      coreLabelReps: 583,
      coreAbsError: 48 - e,
      phantomReps: i === 0 ? phantom : 0,
      phantomByClip: (i === 0 && phantom
        ? { 'neg:squat': phantom }
        : {}) as Record<string, number>,
      maxHoldErrorMs: 300,
    }));

  it('G2 takes p10 for the core and the worst seed for phantoms', () => {
    const s = summarizeSeeds(seeds([42, 43, 44, 44, 44, 44, 44, 44, 44, 44]));
    expect(s.coreP10).toBe(43);
    expect(s.coreMin).toBe(42);
    expect(seedVerdict(s, 43).pass).toBe(true);
    const bad = summarizeSeeds(
      seeds([44, 44, 44, 44, 44, 44, 44, 44, 44, 44], 1)
    );
    expect(bad.phantomMax).toBe(1);
    expect(seedVerdict(bad, 43).pass).toBe(false);
  });

  it('G2 threshold is max(43, G1 - 2) and G6 is G1 - 2 (QC-R09)', () => {
    expect(g2MinCoreP10(44)).toBe(43);
    expect(g2MinCoreP10(45)).toBe(43);
    expect(g2MinCoreP10(46)).toBe(44);
    expect(g2MinCoreP10(48)).toBe(46);
    expect(g6MinCore(46)).toBe(44);
    const s = summarizeSeeds(seeds([43, 44, 44, 44, 44, 44, 44, 44, 44, 44]));
    expect(s.coreP10).toBe(44);
    expect(seedVerdict(s, g2MinCoreP10(46)).pass).toBe(true);
    expect(seedVerdict(s, g2MinCoreP10(47)).pass).toBe(false);
  });

  it('f_min is the lowest level with every higher level passing', () => {
    const lv = (level: string, pass: boolean): LevelResult => ({
      level,
      cells: [],
      pass,
    });
    expect(
      fMin([lv('15', true), lv('10', true), lv('7.5', false), lv('5', true)])
    ).toBe('10');
    expect(fMin([lv('15', false), lv('10', true)])).toBeNull();
    expect(
      fMin([lv('15', true), lv('10', true), lv('7.5', true), lv('5', true)])
    ).toBe('5');
  });

  it('leave-one-subject-out picks the parameter without the held subject', () => {
    const per = new Map([
      [
        1,
        new Map([
          ['a', { exact: 5, runs: 5 }],
          ['b', { exact: 0, runs: 5 }],
        ]),
      ],
      [
        2,
        new Map([
          ['a', { exact: 3, runs: 5 }],
          ['b', { exact: 4, runs: 5 }],
        ]),
      ],
    ]);
    const rows = leaveOneSubjectOut([1, 2], per);
    // Held a: train on b → 2 is best → a scores 3.
    expect(rows[0]).toMatchObject({ subject: 'a', chosen: 2, heldExact: 3 });
    // Held b: train on a → 1 is best → b scores 0.
    expect(rows[1]).toMatchObject({ subject: 'b', chosen: 1, heldExact: 0 });
  });
});

describe('parseSimArgs', () => {
  it('returns null without simulation flags', () => {
    expect(
      parseSimArgs(['--detector', 'mp-full', '--split', 'dev'])
    ).toBeNull();
  });

  it('maps --fps to its grid cells, default seeds 1-10 and jitter 0.2', () => {
    const a = parseSimArgs(['--fps', '7.5'])!;
    expect(a.cells).toEqual(FPS_GRID['7.5']);
    expect(a.seeds).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(a.jitter).toBe(0.2);
  });

  it('takes one cell, noise, AR(1) and a profile', () => {
    const a = parseSimArgs([
      '--camera-fps',
      '15',
      '--busy-ms',
      '90',
      '--noise',
      '0.004',
      '--noise-ar1',
      '--profile',
      'apple-vision',
      '--seeds',
      '1-2',
    ])!;
    expect(a.cells).toEqual([{ cameraFps: 15, busyMs: 90 }]);
    expect(a.noise).toEqual({ sigma: 0.004, rho: 0.8 });
    expect(a.profile).toBe('apple-vision');
    expect(a.seeds).toEqual([1, 2]);
  });

  it('rejects bad combinations', () => {
    expect(() => parseSimArgs(['--fps', '12'])).toThrow(/--fps takes/);
    expect(() => parseSimArgs(['--camera-fps', '30'])).toThrow(/together/);
    expect(() =>
      parseSimArgs(['--camera-fps', '24', '--busy-ms', '1'])
    ).toThrow(/30 or 15/);
    expect(() =>
      parseSimArgs(['--fps', '10', '--camera-fps', '30', '--busy-ms', '5'])
    ).toThrow(/exclusive/);
    expect(() => parseSimArgs(['--noise-ar1'])).toThrow(/needs --noise/);
    expect(() => parseSimArgs(['--profile', 'mlkit'])).toThrow(
      /--profile takes/
    );
    expect(() => parseSimArgs(['--jitter', '0.6'])).toThrow(/below 0.5/);
  });
});

describe('downsample (QC-R08 comparison)', () => {
  it('keeps about fps frames per second, in order, per seed', () => {
    const src = frames(601, 30);
    const out = downsample(src, 10, 1);
    expect(rateOf(out)).toBeGreaterThan(9);
    expect(rateOf(out)).toBeLessThan(11);
    expect(downsample(src, 10, 1)).toEqual(out);
    expect(rateOf(downsample(src, 12, 2, 0))).toBeCloseTo(12, 0);
    expect(() => downsample(src, 0, 1)).toThrow();
  });

  it('is a flag of its own', () => {
    expect(parseSimArgs(['--downsample', '12'])!.downsampleFps).toBe(12);
    expect(() => parseSimArgs(['--downsample', '12', '--fps', '10'])).toThrow(
      /excludes/
    );
  });
});
