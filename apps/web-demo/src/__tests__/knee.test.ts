/**
 * R16 (ADR-0025): the knee exercises in the demo's list, the per-rep knee
 * report of a set (Runner and the guided workout), and its texts.
 */
import { describe, expect, it } from '@jest/globals';
import type { PoseFrame } from '@gfe/core';
import {
  EXERCISES,
  EXERCISE_IDS,
  isBetaExercise,
  startSafetyLine,
} from '../lib/content';
import { GuidedRun } from '../lib/guidedRun';
import { STRINGS } from '../lib/i18n';
import { startPose } from '../lib/poses';
import { Runner } from '../lib/runner';
import { ReplaySource } from '../lib/sources';
import {
  deg,
  kneeColumns,
  KNEE_CONTEXT,
  kneeRepNotes,
  kneeSetNote,
  showKneeContext,
} from '../components/KneeReport';
import type { KneeSetReport } from '@gfe/core';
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
  it('lists both knee exercises as experimental, each with its own start pose', () => {
    expect(EXERCISE_IDS).toEqual(
      expect.arrayContaining(['single-leg-squat', 'step-down'])
    );
    expect(isBetaExercise('squat')).toBe(false);
    for (const id of ['single-leg-squat', 'step-down'] as const) {
      expect(isBetaExercise(id)).toBe(true);
      expect(EXERCISES[id]!.kneeReport!.fppa).toBe(true);
      expect(startPose(id)).not.toBe(startPose('squat'));
    }
    // R16 third pass: the step-down finds its stance leg by position.
    expect(EXERCISES['step-down']!.kneeReport!.stance).toBe('higherAnkle');
    expect(EXERCISES['single-leg-squat']!.kneeReport!.stance).toBeUndefined();
    expect(EXERCISES.squat!.kneeReport).toBeUndefined();
  });

  it('gives the knee report of a set through the runner, FPPA withheld without a camera check', () => {
    // Synthetic landmarks carry no depth (z): the squareness check cannot
    // run, so FPPA is withheld with its reason, never shown as a number.
    const def = EXERCISES['single-leg-squat']!;
    const runner = new Runner({ def, locale: 'vi', armed: true });
    for (const f of frontSet(4)) runner.feed(f, f.t);
    const r = runner.knee()!;
    expect(r.view).toBe('front');
    expect(r.reps).toHaveLength(4);
    expect(r.fppa).toBe(true);
    expect(r.frontal!.ok).toBeNull();
    expect(r.nullReasons.fppa).toBe('frontalUnknown');
    expect(kneeSetNote(r)).toBe('knee.null.frontalUnknown');
    expect(kneeColumns(r).map((c) => c.key)).toEqual(['knee.lean']);
    for (const rep of r.reps) expect(rep.fppa).toBeNull();
    // R17: no published-value context beside a withheld FPPA.
    expect(showKneeContext(r, 'single-leg-squat')).toBe(false);
  });

  it('shows the stance FPPA column and per-rep reasons when the camera is square', () => {
    const report: KneeSetReport = {
      view: 'front',
      stanceRule: 'stillest',
      fppa: true,
      flexion: false,
      frontal: { yawDeg: 3, refFrames: 40, ok: true },
      reps: [
        {
          index: 1,
          startT: 0,
          endT: 2000,
          bottomT: 1000,
          stance: 'left',
          fppa: 12.3,
          fppaWithheld: null,
          thighMinRatio: 0.85,
          flex: null,
          flexWithheld: 'frontView',
          trunkLeanBottom: 10,
        },
        {
          index: 2,
          startT: 3000,
          endT: 5000,
          bottomT: 4000,
          stance: 'left',
          fppa: null,
          fppaWithheld: 'depth',
          thighMinRatio: 0.6,
          flex: null,
          flexWithheld: 'frontView',
          trunkLeanBottom: 12,
        },
      ],
      summary: {
        fppa: { mean: 12.3, min: 12.3, max: 12.3, n: 1 },
        flex: null,
        trunkLeanBottom: { mean: 11, min: 10, max: 12, n: 2 },
      },
      nullReasons: { flex: 'frontView' },
      mdcDeg: 9.2,
    };
    expect(kneeColumns(report).map((c) => c.key)).toEqual([
      'knee.fppa',
      'knee.lean',
    ]);
    expect(kneeRepNotes(report)).toEqual([{ rep: 2, key: 'knee.why.depth' }]);
    expect(kneeSetNote(report)).toBe('knee.null.frontView');
    // R17: context only beside a shown FPPA, only for the single-leg squat.
    expect(showKneeContext(report, 'single-leg-squat')).toBe(true);
    expect(showKneeContext(report, 'step-down')).toBe(false);
    expect(
      showKneeContext(
        {
          ...report,
          nullReasons: { ...report.nullReasons, fppa: 'frontalFail' },
        },
        'single-leg-squat'
      )
    ).toBe(false);
    expect(
      showKneeContext(
        {
          ...report,
          reps: report.reps.map((r) => ({ ...r, fppa: null })),
          summary: { ...report.summary, fppa: null },
        },
        'single-leg-squat'
      )
    ).toBe(false);
    expect(
      showKneeContext(
        {
          ...report,
          view: 'side',
          fppa: false,
          nullReasons: { fppa: 'sideView' },
        },
        'single-leg-squat'
      )
    ).toBe(false);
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
      expect(s['exercise.betaNote'].length).toBeGreaterThan(40);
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
    // R17: the prospective pain cut-off is not shown to people.
    expect(KNEE_CONTEXT.map((c) => c.key)).toEqual(['knee.context.her14']);
    for (const locale of ['vi', 'en'] as const) {
      expect(
        Object.keys(STRINGS[locale]).filter((k) => k.includes('nak20'))
      ).toEqual([]);
      expect(Object.values(STRINGS[locale]).join(' ')).not.toMatch(/4[,.]81/);
    }
  });

  it('shows a pre-start safety line for both beta exercises, in both languages, and none for the others (R17)', () => {
    for (const id of ['single-leg-squat', 'step-down']) {
      expect(startSafetyLine(id, 'vi')).toMatch(/tường hoặc ghế chắc/);
      expect(startSafetyLine(id, 'vi')).toMatch(/Gối đau thì dừng lại\.$/);
      expect(startSafetyLine(id, 'en')).toMatch(/Stop if your knee hurts\.$/);
    }
    expect(startSafetyLine('step-down', 'vi')).toMatch(/^Dùng bục thấp/);
    expect(startSafetyLine('step-down', 'en')).toMatch(/low step/);
    for (const id of EXERCISE_IDS) {
      if (!isBetaExercise(id)) {
        expect(startSafetyLine(id, 'vi')).toBeNull();
        expect(startSafetyLine(id, 'en')).toBeNull();
      }
    }
    for (const locale of ['vi', 'en'] as const)
      expect(STRINGS[locale]['exercise.safetyTitle']).toBeTruthy();
  });
});
