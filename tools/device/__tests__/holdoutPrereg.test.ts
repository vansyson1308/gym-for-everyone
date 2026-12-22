/**
 * The holdout report's M1-6 and M1-7 verdicts follow docs/qc/PREREG-R19.md
 * sections 3 and 4. Everything here is synthetic: labels in the holdout
 * label format and made-up app replay reports.
 */
import { describe, expect, it } from '@jest/globals';
import * as path from 'node:path';
import type { ExerciseDef } from '@gfe/core';
import {
  loadDefs,
  M1_6,
  M1_7,
  type ClipLabels,
  type Evaluation,
  type LabellerReading,
} from '../../fixtures/evalLib';
import {
  EDGE_CUT_TOLERANCE,
  exerciseVerdict,
  faultVerdict,
  genCounts,
  genRight,
  holdoutMarkdown,
  holdoutRows,
  isEdgeCut,
  M1_7_MAX_FALSE,
  rightByPrereg,
  withStrict,
  type Gen,
  type HoldoutRow,
} from '../holdoutReport';
import type { AppReplayReport, PlannedClip } from '../replayLib';

const ROOT = path.resolve(__dirname, '../../..');
const realDefs = loadDefs(path.join(ROOT, 'content/exercises'));

/**
 * The exercise definitions with the push-up rules' `speak` set here, so the
 * tests do not depend on which rules the content currently lets the coach
 * say. Default: both push-up rules are spoken.
 */
function defsWith(
  speak: Record<string, boolean> = {}
): Map<string, ExerciseDef> {
  const pushup = realDefs.get('pushup')!;
  const formRules = pushup.formRules.map((r) => ({
    ...r,
    speak: speak[r.id] ?? true,
  }));
  return new Map(realDefs).set('pushup', {
    ...pushup,
    formRules,
  } as ExerciseDef);
}
const defs = defsWith();

type Faults = { tMs: number; ruleId: string }[];

const plan = (clipId: string, exercise = 'squat'): PlannedClip => ({
  id: clipId,
  clipId,
  exercise,
  detector: 'mp-full',
  view: 'side',
  url: '',
  sha256: '',
  cut: null,
  offsetMs: 0,
  durationS: 30,
  file: `${clipId}.mp4`,
  shard: 0,
});

const report = (
  id: string,
  reps: number,
  faults: Faults = [],
  exercise = 'squat'
): AppReplayReport => ({
  id,
  exercise,
  frames: 900,
  framesWithPose: 900,
  reps: { total: reps, valid: reps, partial: 0 },
  repCountMs: Array.from({ length: reps }, (_, i) => 1000 * (i + 1)),
  faultEvents: faults.map((f) => ({ ...f, announce: true })),
  perf: {
    detectFps: 30,
    inferP50: null,
    inferP95: null,
    decodeP50: null,
    jsP95: null,
  },
});

const lab = (
  id: string,
  ev: Partial<Evaluation> = {},
  extra: Partial<ClipLabels> = {}
): ClipLabels => ({
  id,
  split: 'holdout',
  evaluate: [{ exercise: 'squat', kind: 'positive', reps: 10, ...ev }],
  method: 't',
  labeledBy: 't',
  reviewed: true,
  inView: true,
  ...extra,
});

/** Two labellers; the given fields are what the second one wrote. */
const labellers = (
  second: Partial<LabellerReading>
): Record<string, LabellerReading> => ({
  first: { reps: 10, bottomsS: [1, 2], startsAtTop: true, endsAtTop: true },
  second: {
    reps: 10,
    bottomsS: [1, 2],
    startsAtTop: true,
    endsAtTop: true,
    ...second,
  },
});
const CUT = { labellers: labellers({ startsAtTop: false }) };
const WHOLE = { labellers: labellers({}) };

type Case = {
  labels: ClipLabels;
  /** Counts of the runs of generation A and B (one number: three runs). */
  a: number | number[];
  b?: number | number[];
  faultsA?: Faults;
  faultsB?: Faults;
  /** Hold clips: the held time every run reports. */
  heldMs?: number;
};

/** Rows (normal and strict) of synthetic clips, three runs a generation. */
function build(cases: readonly Case[], d: Map<string, ExerciseDef> = defs) {
  const labels = new Map(cases.map((c) => [c.labels.id, c.labels]));
  const runs = (c: Case, counts: number | number[], faults?: Faults) => {
    const list = typeof counts === 'number' ? [counts, counts, counts] : counts;
    const exercise = c.labels.evaluate[0]!.exercise;
    return list.map((n) => ({
      ...report(c.labels.id, n, faults, exercise),
      ...(c.heldMs === undefined ? {} : { heldMs: c.heldMs }),
    }));
  };
  const reports = {
    A: new Map(cases.map((c) => [c.labels.id, runs(c, c.a, c.faultsA)])),
    B: new Map(
      cases.map((c) => [
        c.labels.id,
        runs(c, c.b ?? c.a, c.faultsB ?? c.faultsA),
      ])
    ),
  };
  const plans = cases.map((c) =>
    plan(c.labels.id, c.labels.evaluate[0]!.exercise)
  );
  const rows = holdoutRows(plans, reports, labels, d);
  const strictRows = withStrict(() => holdoutRows(plans, reports, labels, d));
  return { rows, strictRows, md: holdoutMarkdown(rows, strictRows) };
}

const row = (rows: readonly HoldoutRow[], id: string) =>
  rows.find((r) => r.clipId === id)!;
const oldRight = (rows: readonly HoldoutRow[], g: Gen) =>
  genCounts(rows, g).exact;

describe('isEdgeCut (PREREG-R19 section 3)', () => {
  it('needs a labeller who wrote startsAtTop or endsAtTop false', () => {
    expect(isEdgeCut({ labellers: labellers({ startsAtTop: false }) })).toBe(
      true
    );
    expect(isEdgeCut({ labellers: labellers({ endsAtTop: false }) })).toBe(
      true
    );
    // One labeller of two is enough.
    expect(
      isEdgeCut({
        labellers: {
          a: { startsAtTop: true, endsAtTop: true },
          b: { startsAtTop: true, endsAtTop: false },
        },
      })
    ).toBe(true);
    expect(isEdgeCut({ labellers: labellers({}) })).toBe(false);
  });

  it('labels without labellers or without the fields are not edge-cut', () => {
    expect(isEdgeCut({})).toBe(false);
    expect(isEdgeCut({ labellers: {} })).toBe(false);
    expect(isEdgeCut({ labellers: { a: { reps: 10, bottomsS: [1] } } })).toBe(
      false
    );
    // Only the boolean false counts, nothing that merely looks falsy.
    const odd = {
      a: { startsAtTop: undefined, endsAtTop: null },
      b: { startsAtTop: 0, endsAtTop: 'false' },
      c: null,
      d: 'cut',
    } as unknown as Record<string, LabellerReading>;
    expect(isEdgeCut({ labellers: odd })).toBe(false);
    expect(
      isEdgeCut({
        labellers: null as unknown as Record<string, LabellerReading>,
      })
    ).toBe(false);
  });

  it('the tolerance and the M1-7 count are the pre-registered ones', () => {
    expect(EDGE_CUT_TOLERANCE).toBe(1);
    expect(M1_7_MAX_FALSE).toBe(1);
    expect(M1_6).toEqual({
      exactClipRatio: 0.9,
      absErrorRatio: 0.05,
      maxHoldErrorMs: 1500,
    });
    expect(M1_7.precision).toBe(0.8);
  });
});

describe('M1-6 right clips (PREREG-R19 section 3)', () => {
  it('an edge-cut clip off by one is right by the new rule, wrong by the old', () => {
    for (const count of [9, 11]) {
      const { rows, strictRows } = build([
        { labels: lab('cut', {}, CUT), a: count },
      ]);
      expect(row(rows, 'cut').edgeCut).toBe(true);
      for (const g of ['A', 'B'] as const) {
        expect(rightByPrereg(row(rows, 'cut'), g)).toBe(true);
        expect(genRight(rows, g)).toBe(1);
        expect(oldRight(rows, g)).toBe(0);
        expect(oldRight(strictRows, g)).toBe(0);
      }
      // The rep error is counted as before: the ±1 only decides "right".
      const v = exerciseVerdict(rows, 'squat');
      expect(v.rightPerGen).toEqual({ A: 1, B: 1 });
      expect(v.edgeCut).toBe(1);
      expect(v.perGen.A.absError).toBe(1);
      expect(v.errorShare).toBeCloseTo(0.1);
      expect(v.pass).toBe(false);
    }
  });

  it('an edge-cut clip off by two is wrong', () => {
    for (const count of [8, 12, 0]) {
      const { rows } = build([{ labels: lab('cut', {}, CUT), a: count }]);
      expect(genRight(rows, 'A')).toBe(0);
      expect(oldRight(rows, 'A')).toBe(0);
    }
  });

  it('a clip that is not edge-cut and off by one is wrong', () => {
    const { rows } = build([
      { labels: lab('whole', {}, WHOLE), a: 9 },
      { labels: lab('dataset'), a: 11 },
      { labels: lab('exact', {}, WHOLE), a: 10 },
    ]);
    expect(rows.map((r) => r.edgeCut)).toEqual([false, false, false]);
    expect(genRight(rows, 'A')).toBe(1);
    expect(oldRight(rows, 'A')).toBe(1);
    expect(rightByPrereg(row(rows, 'whole'), 'A')).toBe(false);
    expect(rightByPrereg(row(rows, 'dataset'), 'A')).toBe(false);
    expect(rightByPrereg(row(rows, 'exact'), 'A')).toBe(true);
  });

  it('repsAlt is still honoured, and the ±1 is measured from reps', () => {
    const alt = { repsAlt: [8, 10] };
    const { rows, strictRows } = build([
      // Not edge-cut: 8 is an accepted count, 9 is not.
      { labels: lab('alt-8', alt, WHOLE), a: 8 },
      { labels: lab('alt-9', alt, WHOLE), a: 9 },
      // Edge-cut: 8 by repsAlt, 9 and 11 by ±1 of reps, 7 is neither (it
      // is within 1 of the alternative 8, which does not count).
      { labels: lab('cut-8', alt, CUT), a: 8 },
      { labels: lab('cut-9', alt, CUT), a: 9 },
      { labels: lab('cut-11', alt, CUT), a: 11 },
      { labels: lab('cut-7', alt, CUT), a: 7 },
    ]);
    const right = (id: string) => rightByPrereg(row(rows, id), 'A');
    expect(right('alt-8')).toBe(true);
    expect(right('alt-9')).toBe(false);
    expect(right('cut-8')).toBe(true);
    expect(right('cut-9')).toBe(true);
    expect(right('cut-11')).toBe(true);
    expect(right('cut-7')).toBe(false);
    expect(genRight(rows, 'A')).toBe(4);
    // Old rule: the two repsAlt clips. Strict rule: none.
    expect(oldRight(rows, 'A')).toBe(2);
    expect(oldRight(strictRows, 'A')).toBe(0);
  });

  it('takes the median run, and a generation without runs is wrong', () => {
    const { rows } = build([
      { labels: lab('cut', {}, CUT), a: [9, 9, 12], b: [] },
      { labels: lab('cut-2', {}, CUT), a: [8, 12, 12], b: [10, 8, 8] },
    ]);
    expect(rightByPrereg(row(rows, 'cut'), 'A')).toBe(true);
    expect(rightByPrereg(row(rows, 'cut'), 'B')).toBe(false);
    expect(rightByPrereg(row(rows, 'cut-2'), 'A')).toBe(false);
    expect(rightByPrereg(row(rows, 'cut-2'), 'B')).toBe(false);
  });

  it('an edge-cut negative clip still counts its phantom reps', () => {
    const { rows, md } = build([
      { labels: lab('pos', {}, CUT), a: 10 },
      { labels: lab('neg', { kind: 'negative', reps: 0 }, CUT), a: [0, 1, 0] },
    ]);
    const v = exerciseVerdict(rows, 'squat');
    expect(v.phantom).toBe(1);
    expect(v.pass).toBe(false);
    expect(genRight(rows, 'A')).toBe(1);
    expect(md).toContain('**M1-6 nhóm lõi: CHƯA ĐẠT**');
  });

  /**
   * n clips of 30 reps, squat and push-up in turn, all edge-cut or none:
   * the first `offA` / `offB` count 29 in generation A / B, the rest 30.
   */
  const group = (n: number, offA: number, offB: number, cut = true): Case[] =>
    Array.from({ length: n }, (_, i) => ({
      labels: lab(
        `${cut ? 'c' : 'w'}${i}`,
        { exercise: i % 2 ? 'pushup' : 'squat', reps: 30 },
        cut ? CUT : WHOLE
      ),
      a: i < offA ? 29 : 30,
      b: i < offB ? 29 : 30,
    }));

  it('the 90% threshold takes the worse generation, by the new rule', () => {
    // 20 edge-cut clips of 30 reps: every one within 1, so new rule 100%.
    // Old rule: A 20/20, B 17/20 = 85%.
    const cut = build(group(20, 0, 3));
    expect(cut.md).toContain(
      '| A | 20 | 20 | 20/20 = 100,0% | 20/20 = 100,0% | 20/20 = 100,0% |'
    );
    expect(cut.md).toContain(
      '| B | 20 | 20 | 20/20 = 100,0% | 17/20 = 85,0% | 17/20 = 85,0% |'
    );
    expect(cut.md).toContain(
      '| Thế hệ kém hơn | 20 | 20 | 100,0% | 85,0% | 85,0% |'
    );
    expect(cut.md).toContain(
      'luật PREREG-R19 mục 3: clip đúng 100,0% (≥ 90,0%) · luật cũ: 85,0% (M1-6 theo luật cũ: CHƯA ĐẠT)'
    );
    // Plank has no clip here, so the group cannot pass (as before).
    expect(cut.md).toContain('**M1-6 nhóm lõi: CHƯA ĐẠT**');

    // The same counts on clips that are not edge-cut: 85% by both rules.
    const whole = build(group(20, 0, 3, false));
    expect(whole.md).toContain(
      '| B | 20 | 0 | 17/20 = 85,0% | 17/20 = 85,0% | 17/20 = 85,0% |'
    );
    expect(whole.md).toContain(
      '| Thế hệ kém hơn | 20 | 0 | 85,0% | 85,0% | 85,0% |'
    );
  });

  /** As build, plus one plank clip labelled 20 s that holds `heldMs`. */
  const buildWithPlank = (cases: readonly Case[], heldMs: number) =>
    build([
      ...cases,
      {
        labels: lab('plank-1', { exercise: 'plank', holdMs: 20000 }),
        a: 0,
        heldMs,
      },
    ]);

  it('the M1 line passes on the new rule where the old one fails', () => {
    // 20 edge-cut clips (10 squat, 10 push-up, 30 reps each); in B three
    // count 29. Error: squat 2/300, push-up 1/300 (≤ 5% each). No negative
    // clip, plank 0,4 s off, no fault detection at all.
    const { md } = buildWithPlank(group(20, 0, 3), 20400);
    expect(md).toContain(
      '| squat | 10/10 | 10/10 | 10/10 / 8/10 | 10/10 / 8/10 | 10/10 | 0/300 | 2/300 | 0 trên 0 clip | – | **ĐẠT** |'
    );
    expect(md).toContain(
      '| pushup | 10/10 | 10/10 | 10/10 / 9/10 | 10/10 / 9/10 | 10/10 | 0/300 | 1/300 | 0 trên 0 clip | – | **ĐẠT** |'
    );
    expect(md).toContain(
      '| plank | – | – | – | – | – | – | – | – | 0,40 s | **ĐẠT** |'
    );
    expect(md).toContain(
      'luật PREREG-R19 mục 3: clip đúng 100,0% (≥ 90,0%) · luật cũ: 85,0% (M1-6 theo luật cũ: CHƯA ĐẠT) · chỉ `reps`: 85,0% · từng bài như bảng trên → **M1-6 nhóm lõi: ĐẠT**'
    );
    expect(md).toContain(
      '**Kết luận M1 trên holdout theo PREREG-R19 (mục 3 và mục 4): M1-6 nhóm lõi ĐẠT · M1-7 push-up ĐẠT → ĐẠT**'
    );
    expect(md).toContain('Luật chấm: **PREREG-R19 mục 3**');
    expect(md).toContain('docs/qc/PREREG-R19.md');
  });

  it('the new rule still fails below 90%, on error share and on the hold', () => {
    // Two of 20 edge-cut clips off by two in B: 18/20 = 90% passes the
    // share; three off by two: 17/20 = 85% fails.
    const off2 = (n: number): Case[] =>
      group(20, 0, 0).map((c, i) => (i < n ? { ...c, b: 28 } : c));
    expect(buildWithPlank(off2(2), 20000).md).toContain(
      '**M1-6 nhóm lõi: ĐẠT**'
    );
    const fail = buildWithPlank(off2(3), 20000).md;
    expect(fail).toContain('| Thế hệ kém hơn | 20 | 20 | 85,0% | 85,0% |');
    expect(fail).toContain('**M1-6 nhóm lõi: CHƯA ĐẠT**');
    expect(fail).toContain('M1-6 nhóm lõi CHƯA ĐẠT · M1-7 push-up ĐẠT → CHƯA');
    // Every clip right by the new rule, but squat's error is 10/100 > 5%.
    const small: Case[] = Array.from({ length: 20 }, (_, i) => ({
      labels: lab(
        `s${i}`,
        { exercise: i % 2 ? 'pushup' : 'squat', reps: 10 },
        CUT
      ),
      a: i % 2 ? 10 : 9,
    }));
    const err = buildWithPlank(small, 20000).md;
    expect(err).toContain('| Thế hệ kém hơn | 20 | 20 | 100,0% | 50,0% |');
    expect(err).toContain('| 10/100 | 10/100 | 0 trên 0 clip | – | **CHƯA');
    expect(err).toContain('**M1-6 nhóm lõi: CHƯA ĐẠT**');
    // The hold threshold is unchanged: 1,6 s off fails.
    expect(buildWithPlank(group(20, 0, 0), 21600).md).toContain(
      '**M1-6 nhóm lõi: CHƯA ĐẠT**'
    );
  });

  it('never prints a clip id', () => {
    const { md } = buildWithPlank(
      [
        ...group(20, 1, 3),
        { labels: lab('neg-zz', { kind: 'negative', reps: 0 }), a: 2 },
        { labels: lab('off-zz', {}, { ...CUT, inView: false }), a: 9 },
      ],
      20000
    );
    for (const id of ['c0', 'c19', 'neg-zz', 'off-zz', 'plank-1']) {
      expect(md).not.toMatch(new RegExp(`\\b${id}\\b`));
    }
    expect(md).not.toMatch(/\bfirst\b|\bsecond\b/);
  });
});

describe('M1-7 push-up faults (PREREG-R19 section 4)', () => {
  const SAG = 'pushup.hipSag';
  const PIKE = 'pushup.hipPike';
  /** A push-up fault clip with `n` labelled hipSag intervals, 4 s apart. */
  const faultClip = (id: string, n: number, complete = true): ClipLabels =>
    lab(id, {
      exercise: 'pushup',
      kind: 'fault',
      reps: 10,
      faults: Array.from({ length: n }, (_, i) => ({
        ruleId: SAG,
        fromMs: 4000 * (i + 1),
        toMs: 4000 * (i + 1) + 1000,
      })),
      ...(complete ? { faultsComplete: true } : {}),
    });
  /** `tp` detections inside the labels, then `fp` far outside them. */
  const detections = (tp: number, fp: number, ruleId = SAG): Faults => [
    ...Array.from({ length: tp }, (_, i) => ({
      tMs: 4000 * (i + 1) + 500,
      ruleId,
    })),
    ...Array.from({ length: fp }, (_, i) => ({
      tMs: 100000 + 5000 * i,
      ruleId,
    })),
  ];
  const one = (
    tp: number,
    fp: number,
    labels = faultClip('f1', 8)
  ): ReturnType<typeof faultVerdict> =>
    faultVerdict(
      build([{ labels, a: 10, faultsA: detections(tp, fp) }]).rows,
      'A'
    );

  it('passes on precision >= 80%', () => {
    const v = one(8, 2);
    expect(v.gate.truePos).toBe(8);
    expect(v.gate.falsePos).toBe(2);
    expect(v.gate.precision).toBeCloseTo(0.8);
    expect(v).toMatchObject({
      byPrecision: true,
      byFalseCount: false,
      pass: true,
    });
    // 7 of 10 = 70%, three false detections: neither branch.
    expect(one(7, 3)).toMatchObject({
      byPrecision: false,
      byFalseCount: false,
      pass: false,
    });
  });

  it('passes on at most one false detection over the set', () => {
    // 1 right, 1 false: precision 50%, one false detection.
    expect(one(1, 1)).toMatchObject({
      byPrecision: false,
      byFalseCount: true,
      pass: true,
    });
    // Two false detections and precision 33%: fails.
    expect(one(1, 2)).toMatchObject({
      byPrecision: false,
      byFalseCount: false,
      pass: false,
    });
    // No detection at all: no precision, zero false detections.
    const none = one(0, 0);
    expect(none.gate.precision).toBeNull();
    expect(none).toMatchObject({
      byPrecision: false,
      byFalseCount: true,
      pass: true,
    });
    // The count is over the whole set: one false detection on each of two
    // clips is two.
    const two = build([
      { labels: faultClip('f1', 2), a: 10, faultsA: detections(0, 1) },
      { labels: faultClip('f2', 2), a: 10, faultsA: detections(0, 1) },
    ]);
    expect(faultVerdict(two.rows, 'A')).toMatchObject({
      byFalseCount: false,
      pass: false,
    });
  });

  it('recall is reported only', () => {
    // 1 of 8 labels detected, no false detection: precision 100%.
    const v = one(1, 0);
    expect(v.gate.recall).toBeCloseTo(1 / 8);
    expect(v.pass).toBe(true);
    expect(v.oldPass).toBe(false);
    // The old rule needs both thresholds.
    expect(one(6, 1).oldPass).toBe(true);
    expect(one(5, 1).oldPass).toBe(false);
  });

  it('ignores the detections of a silent rule', () => {
    const cases: Case[] = [
      {
        labels: faultClip('f1', 2),
        a: 10,
        faultsA: [...detections(2, 0), ...detections(0, 5, PIKE)],
      },
    ];
    // hipPike spoken: five false detections, precision 2/7.
    const spoken = faultVerdict(build(cases).rows, 'A');
    expect(spoken.gate.falsePos).toBe(5);
    expect(spoken.pass).toBe(false);
    // hipPike silent (`speak: false`): its detections are not counted.
    const silent = faultVerdict(
      build(cases, defsWith({ [PIKE]: false })).rows,
      'A'
    );
    expect(silent.gate).toMatchObject({ truePos: 2, falsePos: 0 });
    expect(silent.gate.precision).toBe(1);
    expect(silent.unjudged).toBe(0);
    expect(silent.pass).toBe(true);
    // Every rule silent: nothing detected, nothing labelled.
    const mute = faultVerdict(
      build(cases, defsWith({ [PIKE]: false, [SAG]: false })).rows,
      'A'
    );
    expect(mute.gate).toMatchObject({ truePos: 0, falsePos: 0, labels: 0 });
    expect(mute).toMatchObject({ byPrecision: false, byFalseCount: true });
  });

  it('both generations must pass, each by either branch', () => {
    const labels = faultClip('f1', 8);
    const md = (a: Faults, b: Faults) =>
      build([{ labels, a: 10, faultsA: a, faultsB: b }]).md;
    // A on precision (8 of 10), B on the false count (1 of 2): pass.
    const mixed = md(detections(8, 2), detections(1, 1));
    expect(mixed).toContain(
      '| A | 80,0% (8/10) | 8 | 2 | 100,0% (8/8) | 0/0 | 0/1 | 0 | precision ≥ 80,0% | ĐẠT |'
    );
    expect(mixed).toContain(
      '| B | 50,0% (1/2) | 1 | 1 | 12,5% (1/8) | 0/0 | 0/1 | 0 | lần báo sai ≤ 1 | ĐẠT |'
    );
    expect(mixed).toContain(
      '**M1-7 push-up (cả hai thế hệ, PREREG-R19 mục 4): ĐẠT** · nhánh quyết định: A: precision ≥ 80,0% · B: lần báo sai ≤ 1 · theo luật cũ (precision ≥ 80,0% và recall ≥ 70,0%): CHƯA ĐẠT'
    );
    // A passes, B fails (1 of 3, two false detections): fail.
    const worse = md(detections(8, 0), detections(1, 2));
    expect(worse).toContain(
      '| A | 100,0% (8/8) | 8 | 0 | 100,0% (8/8) | 0/0 | 0/1 | 0 | cả hai (precision ≥ 80,0%; lần báo sai ≤ 1) | ĐẠT |'
    );
    expect(worse).toContain(
      '| B | 33,3% (1/3) | 1 | 2 | 12,5% (1/8) | 0/0 | 0/1 | 0 | không nhánh nào | CHƯA ĐẠT |'
    );
    expect(worse).toContain(
      '**M1-7 push-up (cả hai thế hệ, PREREG-R19 mục 4): CHƯA ĐẠT**'
    );
    expect(worse).toContain('M1-7 push-up CHƯA ĐẠT → CHƯA ĐẠT**');
    expect(mixed).toContain('Luật chấm: **PREREG-R19 mục 4**');
  });

  it('takes the median run and only in-view push-up clips', () => {
    const { rows } = build([
      { labels: faultClip('f1', 2), a: 10, faultsA: detections(2, 0) },
      // Off view: its five false detections are not in the set.
      {
        labels: { ...faultClip('off', 2), inView: false },
        a: 10,
        faultsA: detections(0, 5),
      },
      // A squat clip's detections are not push-up faults.
      {
        labels: lab('sq', { kind: 'fault', faultsComplete: true }),
        a: 10,
        faultsA: detections(0, 5),
      },
    ]);
    expect(faultVerdict(rows, 'A')).toMatchObject({
      clips: 1,
      missing: 0,
      pass: true,
    });
    expect(faultVerdict(rows, 'A').gate).toMatchObject({
      truePos: 2,
      falsePos: 0,
    });
  });

  it('a clip without runs closes the false-count branch only', () => {
    const cases: Case[] = [
      { labels: faultClip('f1', 8), a: 10, b: [], faultsA: detections(8, 2) },
      { labels: faultClip('f2', 2), a: 10, faultsA: [] },
    ];
    const { rows } = build(cases);
    // A: both clips measured, 80% precision.
    expect(faultVerdict(rows, 'A')).toMatchObject({ missing: 0, pass: true });
    // B: one clip has no run, nothing detected on the other. Zero false
    // detections were seen, but not over the whole set.
    expect(faultVerdict(rows, 'B')).toMatchObject({
      clips: 2,
      missing: 1,
      byPrecision: false,
      byFalseCount: false,
      pass: false,
    });
    // No in-view push-up clip at all: nothing to pass on.
    expect(
      faultVerdict(build([{ labels: lab('sq'), a: 10 }]).rows, 'A')
    ).toMatchObject({ clips: 0, pass: false });
  });

  it('detections on clips without faultsComplete are shown, not judged', () => {
    // As before PREREG-R19: a detection outside the labels of a clip whose
    // faults are not all labelled may be real, so it is not a false one.
    const { rows, md } = build([
      {
        labels: faultClip('open', 2, false),
        a: 10,
        faultsA: detections(1, 3),
      },
    ]);
    const v = faultVerdict(rows, 'A');
    expect(v.gate).toMatchObject({ truePos: 1, falsePos: 0 });
    expect(v.unjudged).toBe(3);
    expect(v.pass).toBe(true);
    expect(md).toContain(
      '| A | 100,0% (1/1) | 1 | 0 | 50,0% (1/2) | 0/0 | 0/1 | 3 | cả hai'
    );
  });
});
