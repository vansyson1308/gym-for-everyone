import { describe, expect, it } from '@jest/globals';
import { JOINT_INDEX, type PoseFrame } from '@gfe/core';
import { SEGMENTS } from '../../../core/src/synth';
import { ANKLE_TO_SHOULDER_RATIO, RealUnits, trackedPoint } from '../units';
import { def, plannedSquat, REAL_NOISE, runSession } from './helpers';

const SQUAT = def('squat');
const HEIGHT = 170;
const even = (n: number) =>
  Array.from({ length: n }, () => ({ downMs: 900, upMs: 800 }));

/** Ankle-to-shoulder length of the synthetic figure, image units. */
const SYNTH_LEG_TORSO = SEGMENTS.shin + SEGMENTS.thigh + SEGMENTS.torso;

/**
 * Known scales of the synthetic person of HEIGHT cm:
 * - "winter": the figure has the proportions of the Winter table, so
 *   ankle-to-shoulder is 0.779 of the height;
 * - "nominal": synth.ts's own label, an adult of ~1.7 m in ~0.8 of the frame,
 *   whose proportions differ from the table (a body unlike the table).
 */
const SCALES = {
  winter: HEIGHT / (SYNTH_LEG_TORSO / ANKLE_TO_SHOULDER_RATIO),
  nominal: HEIGHT / 0.8,
};

/** True hip travel of each rep (noiseless frames), image units. */
function trueTravel(
  frames: readonly PoseFrame[],
  t0: number,
  t1: number
): number {
  const i = JOINT_INDEX.left_hip!;
  const ys = frames
    .filter((f) => f.t >= t0 && f.t <= t1)
    .map((f) => f.lm[i]!.y);
  return Math.max(...ys) - Math.min(...ys);
}

function measure(noise: number, seed: number) {
  const plan = even(5);
  const clean = plannedSquat(plan, { noise: 0, seed });
  const frames = noise === 0 ? clean : plannedSquat(plan, { noise, seed });
  const { session, events } = runSession(frames, {
    def: SQUAT,
    targetReps: 5,
    heightCm: HEIGHT,
  });
  // Truth: the noiseless hip over the same rep window (same timeline).
  const windows = events.flatMap((e) =>
    e.type === 'REP_DONE' ? [{ startT: e.rep.startT, endT: e.rep.endT }] : []
  );
  return session.state().repHistory.map((r, k) => ({
    measured: r.travelCm!,
    truthUnits: trueTravel(clean, windows[k]!.startT, windows[k]!.endT),
    liftSpeed: r.liftSpeedCmS!,
  }));
}

const relErr = (measured: number, truth: number) => (measured - truth) / truth;

describe('RealUnits (R12 phần A.c)', () => {
  it('tracks hips for squats, shoulders for push-ups, nothing for holds', () => {
    expect(trackedPoint(SQUAT)).toBe('hip');
    expect(trackedPoint(def('pushup'))).toBe('shoulder');
    expect(trackedPoint(def('plank'))).toBeNull();
  });

  it('rejects implausible heights and is off without one', () => {
    expect(() => new RealUnits(40, 'hip')).toThrow(RangeError);
    const u = new RealUnits(null, 'hip');
    expect(u.cmPerUnit()).toBeNull();
    expect(u.travelCm(0, 1000)).toBeNull();
    const { session } = runSession(plannedSquat(even(4)), {
      def: SQUAT,
      targetReps: 4,
    });
    for (const r of session.state().repHistory) {
      expect(r.travelCm).toBeNull();
      expect(r.liftSpeedCmS).toBeNull();
    }
  });

  const report: string[] = [];
  for (const [noiseName, noise] of [
    ['none', 0],
    ['dev', REAL_NOISE],
  ] as const) {
    it(`measures hip travel on synth with a known scale (noise ${noiseName})`, () => {
      const errs = { winter: [] as number[], nominal: [] as number[] };
      for (const seed of [3, 5, 8]) {
        for (const m of measure(noise, seed)) {
          expect(m.measured).toBeGreaterThan(0);
          expect(m.liftSpeed).toBeGreaterThan(0);
          errs.winter.push(relErr(m.measured, m.truthUnits * SCALES.winter));
          errs.nominal.push(relErr(m.measured, m.truthUnits * SCALES.nominal));
        }
      }
      const worst = (xs: number[]) => Math.max(...xs.map(Math.abs));
      const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
      report.push(
        `noise=${noiseName} reps=${errs.winter.length} ` +
          `winter mean=${(100 * mean(errs.winter)).toFixed(1)}% worst=${(100 * worst(errs.winter)).toFixed(1)}% ` +
          `nominal mean=${(100 * mean(errs.nominal)).toFixed(1)}% worst=${(100 * worst(errs.nominal)).toFixed(1)}%`
      );
      // Bounds fixed after the first measurement (R12 round log): a body with
      // the table's proportions is within 10 %; one unlike it, within 15 %.
      expect(worst(errs.winter)).toBeLessThan(0.1);
      expect(worst(errs.nominal)).toBeLessThan(0.15);
    });
  }

  it('reports the measured error', () => {
    if (process.env.GFE_REPORT) console.log(report.join('\n'));
    expect(report).toHaveLength(2);
  });
});
