import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  accuracyGate,
  applyWindow,
  aggregate,
  evaluateAll,
  faultGate,
  faultGateLine,
  gateLine,
  faultEpisodes,
  isOnSetup,
  loadClips,
  loadDefs,
  matchReps,
  predictWithEngine,
  readManifestViews,
  scoreFaults,
  silentRules,
  toMarkdown,
  MEASURABLE_FAULTS,
  type ClipResult,
} from '../evalLib';
import { addNoise } from '../simulate';
import { syntheticClips } from '../synthetic';
import type { ExerciseDef } from '@gfe/core';

const ROOT = path.resolve(__dirname, '../../..');

describe('matchReps', () => {
  it('matches nearest detections within the tolerance, once each', () => {
    const m = matchReps([1000, 3000, 5000], [1100, 2950, 2990, 9000], 300);
    expect(m.matched).toBe(2);
    expect(m.errorsMs).toEqual([100, -10]);
  });

  it('matches nothing when there are no detections', () => {
    expect(matchReps([1000], [])).toEqual({ matched: 0, errorsMs: [] });
  });
});

describe('fault scoring', () => {
  it('groups detections of one rule into episodes', () => {
    const eps = faultEpisodes(
      [
        { t: 100, ruleId: 'a' },
        { t: 900, ruleId: 'a' },
        { t: 5000, ruleId: 'a' },
        { t: 950, ruleId: 'b' },
      ],
      1500
    );
    expect(eps).toEqual([
      { ruleId: 'a', fromMs: 100, toMs: 900 },
      { ruleId: 'b', fromMs: 950, toMs: 950 },
      { ruleId: 'a', fromMs: 5000, toMs: 5000 },
    ]);
  });

  it('counts hits, misses and false positives', () => {
    const labels = [
      { ruleId: 'a', fromMs: 1000, toMs: 2000 },
      { ruleId: 'b', fromMs: 1000, toMs: 2000 },
    ];
    const events = [
      { t: 1500, ruleId: 'a' },
      { t: 8000, ruleId: 'a' },
      { t: 1500, ruleId: 'c' },
    ];
    expect(scoreFaults(labels, events, true)).toEqual({
      faultHits: 1,
      faultMisses: 1,
      faultTruePos: 1,
      faultFalsePos: 2,
      mildFaultHits: 0,
      mildFaultMisses: 0,
    });
    // Incompletely labelled clips cannot produce false positives.
    expect(scoreFaults(labels, events, false).faultFalsePos).toBe(0);
  });

  it('counts recall on clear labels and reports mild ones apart (R07)', () => {
    const labels = [
      { ruleId: 'a', fromMs: 1000, toMs: 2000, grade: 'clear' as const },
      { ruleId: 'a', fromMs: 5000, toMs: 6000, grade: 'mild' as const },
      { ruleId: 'b', fromMs: 1000, toMs: 2000, grade: 'mild' as const },
    ];
    const events = [
      { t: 1500, ruleId: 'a' },
      { t: 5500, ruleId: 'a' },
      { t: 9000, ruleId: 'a' },
    ];
    // The detection inside the mild label is a true positive; recall only
    // sees the clear label.
    expect(scoreFaults(labels, events, true)).toEqual({
      faultHits: 1,
      faultMisses: 0,
      faultTruePos: 2,
      faultFalsePos: 1,
      mildFaultHits: 1,
      mildFaultMisses: 1,
    });
  });
});

describe('evaluation on fixtures', () => {
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const clips = [
    ...loadClips(path.join(ROOT, 'fixtures')),
    ...syntheticClips(),
  ];
  const results = evaluateAll(clips, defs);

  it('scores every labelled evaluation', () => {
    const expected = clips.reduce((s, c) => s + c.labels.evaluate.length, 0);
    expect(results).toHaveLength(expected);
  });

  it('gets the synthetic clips right (framework self-check)', () => {
    for (const r of results.filter((x) => x.synthetic)) {
      expect(r.missedReps).toBe(0);
      expect(r.falseReps).toBe(0);
      expect(r.faultMisses).toBe(0);
      expect(r.faultFalsePos).toBe(0);
      if (r.mode === 'hold') {
        expect(Math.abs(r.predHoldMs! - r.labelHoldMs!)).toBeLessThan(1000);
      }
    }
  });

  it('aggregates per exercise and renders a markdown table', () => {
    const rows = aggregate(results);
    expect(rows.map((r) => r.exercise)).toEqual(
      [...new Set(results.map((r) => r.exercise))].sort()
    );
    const md = toMarkdown(rows);
    expect(md.split('\n')).toHaveLength(rows.length + 2);
  });

  it('computes precision and recall from clip results', () => {
    const base: ClipResult = {
      clipId: 'x',
      split: 'dev',
      view: 'side',
      onSetup: true,
      exercise: 'e',
      kind: 'fault',
      synthetic: false,
      mode: 'rep',
      labelReps: 3,
      predReps: 4,
      predValidReps: 3,
      matchedReps: 3,
      falseReps: 1,
      missedReps: 0,
      timingErrorsMs: [100, -100],
      labelHoldMs: null,
      predHoldMs: null,
      faultHits: 1,
      faultMisses: 1,
      faultTruePos: 3,
      faultFalsePos: 1,
    };
    const [row] = aggregate([base]);
    expect(row!.faultPrecision).toBeCloseTo(0.75);
    expect(row!.faultRecall).toBeCloseTo(0.5);
    expect(row!.meanAbsTimingMs).toBe(100);
    expect(row!.meanAbsCountError).toBe(1);
  });
});

describe('accuracyGate (M1-6)', () => {
  const rep = (labelReps: number, predReps: number): ClipResult => ({
    clipId: `c${labelReps}-${predReps}`,
    split: 'holdout',
    view: 'side',
    onSetup: true,
    exercise: 'squat',
    kind: labelReps === 0 ? 'negative' : 'positive',
    synthetic: false,
    mode: 'rep',
    labelReps,
    predReps,
    predValidReps: predReps,
    matchedReps: Math.min(labelReps, predReps),
    falseReps: Math.max(0, predReps - labelReps),
    missedReps: Math.max(0, labelReps - predReps),
    timingErrorsMs: [],
    labelHoldMs: null,
    predHoldMs: null,
    faultHits: 0,
    faultMisses: 0,
    faultTruePos: 0,
    faultFalsePos: 0,
  });
  const hold = (label: number, pred: number): ClipResult => ({
    ...rep(1, 1),
    mode: 'hold',
    labelReps: null,
    labelHoldMs: label,
    predHoldMs: pred,
  });
  const ten = Array.from({ length: 10 }, () => rep(10, 10));

  it('passes when every threshold is met', () => {
    const g = accuracyGate([...ten.slice(1), rep(10, 9), hold(30000, 29000)]);
    expect(g).toMatchObject({
      exactClips: 9,
      repClips: 10,
      labelReps: 100,
      absCountError: 1,
      negativeFalseReps: 0,
      maxAbsHoldErrorMs: 1000,
      pass: true,
    });
    expect(gateLine(g)).toMatch(/9\/10 = 90%.*1\/100 rep = 1\.0%.*ĐẠT/);
  });

  it('fails on too few exact clips, too much error, ghost reps or holds', () => {
    expect(accuracyGate([...ten.slice(2), rep(10, 9), rep(10, 9)]).pass).toBe(
      false
    );
    expect(accuracyGate([...ten.slice(1), rep(10, 3)]).pass).toBe(false);
    expect(accuracyGate([...ten, rep(0, 1)]).pass).toBe(false);
    expect(accuracyGate([...ten, hold(30000, 28000)]).pass).toBe(false);
    expect(accuracyGate([]).pass).toBe(false);
    expect(gateLine(accuracyGate([]))).toMatch(/CHƯA ĐẠT/);
  });
});

describe('faultGate (M1-7)', () => {
  const clip = (
    exercise: string,
    kind: ClipResult['kind'],
    f: Pick<
      ClipResult,
      'faultHits' | 'faultMisses' | 'faultTruePos' | 'faultFalsePos'
    >
  ): ClipResult => ({
    clipId: `${exercise}-${kind}`,
    split: 'holdout',
    view: 'side',
    onSetup: true,
    exercise,
    kind,
    synthetic: false,
    mode: 'rep',
    labelReps: 5,
    predReps: 5,
    predValidReps: 5,
    matchedReps: 5,
    falseReps: 0,
    missedReps: 0,
    timingErrorsMs: [],
    labelHoldMs: null,
    predHoldMs: null,
    ...f,
  });
  const hit = {
    faultHits: 1,
    faultMisses: 0,
    faultTruePos: 1,
    faultFalsePos: 0,
  };
  const all = ['squat', 'pushup', 'plank', 'lunge'].map((e) =>
    clip(e, 'fault', hit)
  );

  it('passes with enough precision, recall and exercises', () => {
    const g = faultGate([
      ...all,
      clip('squat', 'positive', {
        ...hit,
        faultHits: 0,
        faultTruePos: 0,
        faultFalsePos: 1,
      }),
    ]);
    expect(g).toMatchObject({ truePos: 4, falsePos: 1, hits: 4, labels: 4 });
    expect(g.precision).toBeCloseTo(0.8);
    expect(g.pass).toBe(true);
    expect(faultGateLine(g)).toMatch(/4\/5 = 80%.*4\/4 nhãn rõ = 100%.*ĐẠT/);
  });

  it('fails on low recall or a missing exercise', () => {
    const missed = {
      faultHits: 0,
      faultMisses: 1,
      faultTruePos: 0,
      faultFalsePos: 0,
    };
    expect(
      faultGate([
        ...all,
        clip('lunge', 'fault', missed),
        clip('plank', 'fault', missed),
      ]).pass
    ).toBe(false);
    // M1-7 asks for squat and push-up only (QC-R03).
    expect(faultGate(all.slice(0, 2)).pass).toBe(true);
    const g = faultGate(all.slice(1));
    expect(g.pass).toBe(false);
    expect(faultGateLine(g)).toMatch(/thiếu squat.*CHƯA ĐẠT/);
    expect(faultGate([]).precision).toBeNull();
  });
});

describe('setup groups (MILESTONES M1-6)', () => {
  const def = (view: 'side' | 'front', alt?: Array<'side' | 'front'>) =>
    ({ camera: { view, altViews: alt } }) as unknown as ExerciseDef;

  it('counts camera.view and altViews as on-setup, anything else as off', () => {
    expect(isOnSetup(def('side'), 'side')).toBe(true);
    expect(isOnSetup(def('side'), 'front')).toBe(false);
    expect(isOnSetup(def('side', ['front']), 'front')).toBe(true);
    expect(isOnSetup(def('side', ['front']), 'oblique')).toBe(false);
    expect(isOnSetup(def('front'), null)).toBe(false);
  });

  it('reads the view of every manifest entry', () => {
    const views = readManifestViews(
      path.resolve(__dirname, '../manifest.yaml')
    );
    expect(views.size).toBeGreaterThan(30);
    expect(views.get('squat-wmc-fitnessscape-a')).toBe('oblique');
    for (const v of views.values()) expect(v).toMatch(/^[a-z]+$/);
  });
});

describe('scoring window and excluded clips (R06)', () => {
  const frames = [0, 100, 200, 300, 400].map((t) => ({ t }));

  it('keeps only frames inside the window, all frames without one', () => {
    expect(applyWindow(frames, undefined)).toHaveLength(5);
    expect(
      applyWindow(frames, { fromMs: 100, toMs: 300, reason: 'x' }).map(
        (f) => f.t
      )
    ).toEqual([100, 200, 300]);
    expect(() =>
      applyWindow(frames, { fromMs: 300, toMs: 300, reason: 'x' })
    ).toThrow(/empty/);
  });

  it('skips excluded clips and windows the frames of the others', () => {
    const clips = loadClips(path.join(ROOT, 'fixtures'));
    expect(clips.some((c) => c.id === 'pushup-mendeley-s013-good-side')).toBe(
      false
    );
    for (const c of clips.filter((x) => x.labels.window)) {
      const w = c.labels.window!;
      expect(w.reason.length).toBeGreaterThan(10);
      expect(c.frames[0]!.t).toBeGreaterThanOrEqual(w.fromMs);
      expect(c.frames[c.frames.length - 1]!.t).toBeLessThanOrEqual(w.toMs);
    }
  });
});

describe('M1-7 scope follows docs/FAULT_TAXONOMY.md (R06)', () => {
  const taxonomy = readFileSync(
    path.resolve(__dirname, '../../../docs/FAULT_TAXONOMY.md'),
    'utf8'
  );
  // Rows of the fault table only (the R07 severity-grade table above it
  // has other columns).
  const faultRows = taxonomy
    .slice(taxonomy.indexOf('## Bảng lỗi'))
    .split('\n')
    .filter((l) => /^\| `[a-z-]+\.[A-Za-z]+` \|/.test(l));

  it('scores exactly the faults the table marks as measurable', () => {
    const measurable = faultRows
      .filter((l) => l.split('|')[5]!.trim().startsWith('đo được'))
      .map((l) => l.match(/`([^`]+)`/)![1]);
    expect([...MEASURABLE_FAULTS].sort()).toEqual(measurable.sort());
  });

  it('every dev fault label has a grade with a reason (R07)', () => {
    const dev = loadClips(path.join(ROOT, 'fixtures')).filter(
      (c) => c.labels.split === 'dev' && !c.labels.excluded
    );
    let graded = 0;
    for (const c of dev) {
      for (const ev of c.labels.evaluate) {
        for (const f of ev.faults ?? []) {
          expect({ id: c.id, rule: f.ruleId, grade: f.grade }).toEqual({
            id: c.id,
            rule: f.ruleId,
            grade: expect.stringMatching(/^(clear|mild)$/),
          });
          expect((f.gradeReason ?? '').length).toBeGreaterThan(30);
          graded += 1;
        }
      }
    }
    expect(graded).toBeGreaterThanOrEqual(18);
  });

  it('content rules use the severity and voice decision of the table', () => {
    const defs = loadDefs(path.join(ROOT, 'content/exercises'));
    const rows = faultRows.map((l) => {
      const c = l.split('|').map((x) => x.trim());
      return { id: c[1]!.replace(/`/g, ''), severity: c[4]!, voice: c[6]! };
    });
    const rules = new Map(
      [...defs.values()].flatMap((d) => d.formRules.map((r) => [r.id, r]))
    );
    let checked = 0;
    for (const row of rows) {
      const rule = rules.get(row.id);
      if (!rule) {
        // No rule: the table must not promise a voice for it.
        expect({ id: row.id, voice: row.voice.startsWith('có') }).toEqual({
          id: row.id,
          voice: false,
        });
        continue;
      }
      checked += 1;
      expect({
        id: row.id,
        severity: rule.severity,
        speaks: (rule as { speak?: boolean }).speak !== false,
      }).toEqual({
        id: row.id,
        severity: row.severity,
        speaks: row.voice.startsWith('có'),
      });
    }
    expect(checked).toBeGreaterThanOrEqual(12);
  });

  it('does not score a not-measurable label or a silent rule', () => {
    const r = scoreFaults(
      [{ ruleId: 'squat.torsoLean', fromMs: 0, toMs: 1000 }],
      [
        { t: 500, ruleId: 'squat.torsoLean' },
        { t: 600, ruleId: 'squat.heelsLifting' },
      ],
      true
    );
    // scoreFaults itself is neutral: the filtering happens in evaluateClip.
    expect(r.faultFalsePos).toBe(1);
    expect(
      silentRules({
        formRules: [{ id: 'a', speak: false }, { id: 'b' }],
      } as never)
    ).toEqual(new Set(['a']));
  });
});

describe('timer mode in the evaluation (R09)', () => {
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const clip = syntheticClips().find(
    (c) =>
      c.labels.evaluate[0]?.exercise === 'squat' &&
      (c.labels.evaluate[0]?.reps ?? 0) > 0
  )!;
  // 2.5 s still in the start pose first: the noise floor is measured there.
  const lead = Array.from({ length: 75 }, (_, i) => ({
    ...clip.frames[0]!,
    t: i * 33,
  }));
  const frames = [
    ...lead,
    ...clip.frames.map((f) => ({ ...f, t: f.t + 2500 })),
  ];
  const noisy = { ...clip, frames: addNoise(frames, { sigma: 0.002 }, 1) };
  const def = defs.get('squat')!;

  it('counts reps as usual while the signal is quiet enough', () => {
    const p = predictWithEngine(noisy, def);
    expect(p.timerModeAt).toBeUndefined();
    expect(p.reps).toBe(clip.labels.evaluate[0]!.reps);
  });

  it('counts no rep after SIGNAL_TOO_NOISY (the app leaves rep mode)', () => {
    // R10: the switch depends on the jitter alone (not k × jitter), so an
    // absurd k no longer forces it. A real case: mp-lite mistracks the first
    // rep of this dev clip and the start-posture window reads 51° of knee
    // jitter, above half the 85° ROM span, at 1.8 s (R10 round log).
    const lite = loadClips(path.join(ROOT, 'fixtures/squat'), 'mp-lite').find(
      (c) => c.id === 'squat-mendeley-s002-good-side'
    )!;
    const p = predictWithEngine(lite, def);
    expect(p.timerModeAt).toBeDefined();
    expect(p.timerModeAt!).toBeLessThan(2000);
    expect(p.reps).toBe(0);
    expect(p.repEnds).toEqual([]);
    // The same clip on mp-full stays in rep mode and counts its 14 reps.
    const full = loadClips(path.join(ROOT, 'fixtures/squat'), 'mp-full').find(
      (c) => c.id === 'squat-mendeley-s002-good-side'
    )!;
    const q = predictWithEngine(full, def);
    expect(q.timerModeAt).toBeUndefined();
    expect(q.reps).toBe(14);
  });
});
