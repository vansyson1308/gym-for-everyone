/**
 * R16 (ADR-0025): the knee exercises in the demo's list, the per-rep knee
 * report of a set (Runner and the guided workout), and its texts.
 */
import { describe, expect, it } from '@jest/globals';
import type { PoseFrame } from '@gfe/core';
import { EXERCISES, EXERCISE_IDS } from '../lib/content';
import { GuidedRun } from '../lib/guidedRun';
import { STRINGS } from '../lib/i18n';
import { startPose } from '../lib/poses';
import { Runner } from '../lib/runner';
import { ReplaySource } from '../lib/sources';
import { deg, kneeColumns, KNEE_CONTEXT } from '../components/KneeReport';
import {
  frontBody,
  renderSequence,
  repProfile,
} from '../../../../packages/core/src/synth';

/** Front view: hips drop 0.09 and the knees move towards the midline. */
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
    { noise: 0.001, seed: 5 }
  );
}

describe('knee exercises in the demo (ADR-0025)', () => {
  it('lists both knee exercises, each with its own start pose', () => {
    expect(EXERCISE_IDS).toEqual(
      expect.arrayContaining(['single-leg-squat', 'step-down'])
    );
    for (const id of ['single-leg-squat', 'step-down'] as const) {
      expect(EXERCISES[id]!.kneeReport).toEqual({ fppa: true });
      expect(startPose(id)).not.toBe(startPose('squat'));
    }
    expect(EXERCISES.squat!.kneeReport).toBeUndefined();
  });

  it('gives the per-rep FPPA of a set through the runner', () => {
    const def = EXERCISES['single-leg-squat']!;
    const runner = new Runner({ def, locale: 'vi', armed: true });
    for (const f of frontSet(4)) runner.feed(f, f.t);
    const r = runner.knee()!;
    expect(r.view).toBe('front');
    expect(r.reps).toHaveLength(4);
    expect(r.fppa).toBe(true);
    expect(kneeColumns(r).map((c) => c.key)).toEqual([
      'knee.fppaLeft',
      'knee.fppaRight',
      'knee.fppaDiff',
      'knee.lean',
    ]);
    for (const rep of r.reps) expect(rep.fppaLeft!).toBeGreaterThan(0);
  });

  it('has no knee report for the other exercises', () => {
    const runner = new Runner({
      def: EXERCISES.squat!,
      locale: 'vi',
      armed: true,
    });
    for (const f of frontSet(2)) runner.feed(f, f.t);
    expect(runner.knee()).toBeNull();
  });

  it('keeps the last set’s knee report in the guided workout', () => {
    const run = new GuidedRun({
      def: EXERCISES['single-leg-squat']!,
      plan: { sets: 2, reps: 3, restSec: 15 },
      locale: 'vi',
      source: new ReplaySource(frontSet(3)),
    });
    run.begin(0);
    let t = 0;
    let guard = 0;
    while (run.snapshot().workout.step !== 'rest' && guard++ < 3000) {
      t += 33;
      run.tick(t);
    }
    const snap = run.snapshot();
    expect(snap.workout.step).toBe('rest');
    expect(snap.lastKnee!.reps).toHaveLength(
      snap.lastSet!.summary!.confirmedReps
    );
    expect(snap.lastKnee!.reps.length).toBeGreaterThan(0);
  });

  it('formats degrees per locale and keeps safety and the error note in both', () => {
    expect(deg(12.34, 'vi')).toBe('12,3°');
    expect(deg(-4, 'en')).toBe('-4.0°');
    expect(deg(null, 'vi')).toBe('—');
    for (const locale of ['vi', 'en'] as const) {
      const s = STRINGS[locale];
      expect(s['knee.safety'].length).toBeGreaterThan(40);
      expect(s['knee.mdc']).toMatch(/9[,.]2°/);
      expect(s['knee.disclaimer'].length).toBeGreaterThan(60);
      // Descriptive only: no risk labels or targets in any knee text.
      for (const [k, v] of Object.entries(s)) {
        if (!k.startsWith('knee.')) continue;
        expect(v).not.toMatch(
          /nguy cơ|rủi ro|\brisk\b|đúng chuẩn|correct depth/i
        );
      }
    }
    for (const c of KNEE_CONTEXT)
      expect(c.url).toMatch(/^https:\/\/doi\.org\/10\./);
  });
});
