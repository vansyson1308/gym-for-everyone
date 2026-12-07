import { describe, expect, it } from '@jest/globals';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import type { ExerciseDef } from '@gfe/core';
import {
  evaluateClip,
  loadClips,
  loadDefs,
  type Clip,
} from '../../fixtures/evalLib';
import {
  clipInfos,
  keepMedianLandmarks,
  readRuns,
  writeDetectorFixtures,
} from '../replay';
import {
  adrScores,
  assignShards,
  chooseDetector,
  clipsCacheKey,
  compareC1,
  isTie,
  type AdrScores,
  compareReplay,
  licenceAllowed,
  pipelineProblems,
  expectedFrames,
  missingFrames,
  CUT_END_MARGIN_S,
  planClips,
  predictionOf,
  replayGates,
  replayMarkdown,
  testLabPlan,
  prunePlan,
  type AppReplayReport,
  type ClipInfo,
} from '../replayLib';

const ROOT = path.resolve(__dirname, '../../..');

const YAML = `videos:
  - id: a-side
    url: https://example.org/a
    license: CC BY 4.0
    exercise: squat
    view: side
    trim: null
    sha256: aaa
  - id: b-side
    url: https://example.org/b
    license: CC BY-SA 4.0
    exercise: squat
    sha256: bbb
  - id: c-side
    url: https://example.org/c
    license: CC0 1.0
    exercise: pushup
  - id: d-session
    url: https://example.org/session.mp4
    license: CC BY 4.0
    exercise: _negative
    view: side
    trim: [100.5, 130.5]
    sha256: ddd
    split: dev  # a comment
`;

const info = (id: string, extra: Partial<ClipInfo> = {}): ClipInfo => ({
  id,
  durationMs: 10000,
  exercises: ['squat'],
  ...extra,
});

const report = (
  id: string,
  total: number,
  extra: Partial<AppReplayReport> = {}
): AppReplayReport => ({
  id,
  exercise: 'squat',
  frames: 100,
  framesWithPose: 90,
  reps: { total, valid: total - 1, partial: 1 },
  perf: {
    detectFps: 12.5,
    inferP50: 40,
    inferP95: 60,
    decodeP50: 3,
    jsP95: 1.2,
  },
  ...extra,
});

describe('replay clip plan', () => {
  it('allows CC0, CC BY and public domain, never SA/NC/ND', () => {
    expect(licenceAllowed('CC BY 4.0')).toBe(true);
    expect(licenceAllowed('CC BY 3.0')).toBe(true);
    expect(licenceAllowed('CC0 1.0')).toBe(true);
    expect(licenceAllowed('Public domain (PD-USGov)')).toBe(true);
    expect(licenceAllowed('CC BY-SA 4.0')).toBe(false);
    expect(licenceAllowed('CC BY-NC 4.0')).toBe(false);
    expect(licenceAllowed(undefined)).toBe(false);
  });

  it('reads the manifest and refuses what cannot be replayed', () => {
    expect(planClips(YAML, [info('a-side')])).toEqual([
      {
        id: 'a-side',
        clipId: 'a-side',
        detector: 'mlkit',
        exercise: 'squat',
        view: 'side',
        url: 'https://example.org/a',
        sha256: 'aaa',
        cut: null,
        offsetMs: 0,
        durationS: 10,
        file: 'a-side.mp4',
        shard: 0,
      },
    ]);
    expect(() => planClips(YAML, [info('b-side')])).toThrow(/not allowed/);
    expect(() => planClips(YAML, [info('c-side')])).toThrow(/sha256/);
    expect(() => planClips(YAML, [info('zzz')])).toThrow(/not in the fixture/);
  });

  it('plans one run per detector without changing the clips cache key', () => {
    const one = planClips(YAML, [info('a-side')]);
    const three = planClips(YAML, [info('a-side')], 2, [
      'mlkit',
      'mp-lite',
      'mp-full',
    ]);
    expect(three.map((p) => [p.id, p.detector, p.file])).toEqual([
      ['a-side--mlkit', 'mlkit', 'a-side.mp4'],
      ['a-side--mp-lite', 'mp-lite', 'a-side.mp4'],
      ['a-side--mp-full', 'mp-full', 'a-side.mp4'],
    ]);
    expect(clipsCacheKey(three)).toBe(clipsCacheKey(one));
    const multi = planClips(
      YAML,
      [info('a-side', { exercises: ['squat', 'lunge'] })],
      1,
      ['mlkit', 'mp-full']
    );
    expect(multi.map((p) => p.id)).toEqual([
      'a-side__squat--mlkit',
      'a-side__lunge--mlkit',
      'a-side__squat--mp-full',
      'a-side__lunge--mp-full',
    ]);
  });

  it('takes the Test Lab subset on every detector (R07, MT-7)', () => {
    const plan = planClips(
      YAML,
      [info('a-side', { exercises: ['squat', 'lunge'] }), info('d-session')],
      2,
      ['mlkit', 'mp-full']
    );
    const sub = testLabPlan(plan, ['a-side'], ['squat']);
    expect(sub.map((p) => [p.id, p.shard])).toEqual([
      ['a-side__squat--mlkit', 0],
      ['a-side__squat--mp-full', 0],
    ]);
    expect(() => testLabPlan(plan, ['zzz'], ['squat'])).toThrow(/zzz/);
  });

  it('drops runs whose clip could not be prepared (source down, R07)', () => {
    const plan = planClips(
      YAML,
      [info('a-side', { exercises: ['squat', 'lunge'] }), info('d-session')],
      2,
      ['mlkit', 'mp-full']
    );
    const files = [...new Set(plan.map((p) => p.file))];
    const keep = files.filter((f) => f.startsWith('a-side'));
    const { kept, dropped } = prunePlan(plan, new Set(keep));
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every((p) => keep.includes(p.file))).toBe(true);
    // Every detector's run of a kept clip stays, so the tables still compare.
    expect(new Set(kept.map((p) => p.detector))).toEqual(
      new Set(['mlkit', 'mp-full'])
    );
    expect(dropped).toEqual(['d-session']);
    expect(prunePlan(plan, new Set(files)).dropped).toEqual([]);
  });

  it('cuts to the trim plus the label window and maps app time back', () => {
    const [p] = planClips(YAML, [
      info('d-session', { window: { fromMs: 2000, toMs: 25000 } }),
    ]);
    // Fixture t = 0 is the trim start; the window is on top of it.
    expect(p!.cut).toEqual({ startS: 102.5, endS: 125.5 + CUT_END_MARGIN_S });
    expect(p!.offsetMs).toBe(2000);
    const [whole] = planClips(YAML, [info('d-session')]);
    expect(whole!.cut).toEqual({ startS: 100.5, endS: 130.5 });
    expect(whole!.offsetMs).toBe(0);
  });

  it('runs a clip scored as several exercises once per exercise, one file', () => {
    const plan = planClips(YAML, [
      info('d-session', { exercises: ['squat', 'lunge'] }),
    ]);
    expect(plan.map((p) => [p.id, p.exercise, p.file])).toEqual([
      ['d-session__squat', 'squat', 'd-session.mp4'],
      ['d-session__lunge', 'lunge', 'd-session.mp4'],
    ]);
  });

  it('balances shards by video length', () => {
    const base = planClips(YAML, [info('a-side')])[0]!;
    const lens = [50, 40, 30, 20, 10, 10];
    const plan = assignShards(
      lens.map((d, i) => ({ ...base, id: `c${i}`, durationS: d })),
      3
    );
    const load = [0, 0, 0];
    for (const p of plan) load[p.shard]! += p.durationS;
    expect(load.sort((a, b) => a - b)).toEqual([50, 50, 60]);
    // Deterministic.
    expect(assignShards(plan, 3)).toEqual(plan);
  });

  it('changes the cache key when a hash or a cut changes', () => {
    const p = planClips(YAML, [info('a-side')]);
    const k1 = clipsCacheKey(p);
    expect(k1).toMatch(/^replay-clips-[0-9a-f]{16}$/);
    expect(clipsCacheKey(p)).toBe(k1);
    expect(clipsCacheKey([{ ...p[0]!, sha256: 'other' }])).not.toBe(k1);
    expect(clipsCacheKey([{ ...p[0]!, cut: { startS: 1, endS: 2 } }])).not.toBe(
      k1
    );
  });

  it('plans every dev clip of the repository (R06)', () => {
    const infos = clipInfos('dev');
    expect(infos.length).toBeGreaterThanOrEqual(90);
    const yaml = readFileSync(
      path.join(ROOT, 'tools/fixtures/manifest.yaml'),
      'utf8'
    );
    const plan = planClips(yaml, infos, 8);
    expect(new Set(plan.map((p) => p.clipId)).size).toBe(infos.length);
    expect(new Set(plan.map((p) => p.shard)).size).toBe(8);
    // No reserved holdout data (QC-R05): MM-Fit w00/w12/w13 and the other
    // Mendeley subjects never appear.
    for (const p of plan) {
      expect(p.url).not.toMatch(/w(00|12|13)_rgb/);
      expect(p.clipId).not.toMatch(/mendeley-s(?!00[12347]|010|013|016)\d{3}/);
    }
  });
});

describe('replay scoring', () => {
  it('maps app times to fixture times', () => {
    const p = predictionOf(
      report('a', 2, {
        repCountMs: [1000, 3000],
        faultEvents: [{ tMs: 500, ruleId: 'x', announce: false }],
        heldMs: 0,
      }),
      2000
    );
    expect(p).toEqual({
      repEnds: [3000, 5000],
      faults: [{ t: 2500, ruleId: 'x' }],
      reps: 2,
      validReps: 1,
      heldMs: 0,
    });
  });

  const clip: Clip = {
    id: 'a-side',
    synthetic: false,
    frames: [],
    labels: {
      id: 'a-side',
      split: 'dev',
      evaluate: [{ exercise: 'squat', kind: 'positive', reps: 5 }],
      method: 'manual',
      labeledBy: 'test',
      reviewed: true,
    },
  };
  const squat = loadDefs(path.join(ROOT, 'content/exercises')).get(
    'squat'
  ) as ExerciseDef;
  const plan = planClips(YAML, [info('a-side')]);
  const mp = () => evaluateClip(clip, clip.labels.evaluate[0]!, squat, 'side');

  it('takes the median run and keeps min and max', () => {
    const rows = compareReplay(
      plan,
      new Map([['a-side', [report('a', 6), report('a', 4), report('a', 5)]]]),
      new Map([['a-side', clip]]),
      new Map([['squat', squat]]),
      mp
    );
    expect(rows[0]!.median).toBe(2);
    expect(rows[0]!.runs.map((r) => r.result!.predReps)).toEqual([6, 4, 5]);
    const g = replayGates(rows, 3);
    expect(g.median.accuracy.exactClips).toBe(1);
    expect(g.perRun.map((x) => x.accuracy.exactClips)).toEqual([0, 0, 1]);
    const md = replayMarkdown(rows, 3, 'abc');
    expect(md).toContain('# device-replay — đường ống ĐẠT');
    expect(md).toContain(
      '| a-side | mlkit | squat | side | 5 | 0 | 4 / 5 / 6 | 0 |'
    );
    expect(md).toContain('mlkit (app, trung vị; min–max)');
    expect(md).toContain('1/1 = 100% (0%–100%)');
  });

  it('fails the pipeline gate on missing runs or a blind detector', () => {
    const rows = compareReplay(
      plan,
      new Map([
        ['a-side', [report('a', 5), { ...report('a', 0), framesWithPose: 0 }]],
      ]),
      new Map([['a-side', clip]]),
      new Map([['squat', squat]]),
      mp
    );
    expect(pipelineProblems(rows, 2)).toEqual([
      'a-side: có lần chạy không thấy người ở khung nào',
    ]);
    expect(pipelineProblems(rows, 3)).toEqual([
      'a-side: 2/3 lần chạy có báo cáo',
    ]);
    expect(replayMarkdown(rows, 3)).toContain('KHÔNG ĐẠT');
  });

  it('fails the pipeline gate when a run decoded part of the video (R07)', () => {
    const video = { durationMs: 10_000, fps: 10 };
    const full = report('a', 5, { video });
    const half = report('a', 4, { video, frames: 50 });
    expect(expectedFrames(full)).toBe(100);
    expect(missingFrames(full)).toBe(false);
    expect(missingFrames(half)).toBe(true);
    // Reports without video info (before R07) are not judged.
    expect(missingFrames(report('a', 5, { frames: 1 }))).toBe(false);
    const rows = compareReplay(
      plan,
      new Map([['a-side', [full, half, full]]]),
      new Map([['a-side', clip]]),
      new Map([['squat', squat]]),
      mp
    );
    expect(pipelineProblems(rows, 3)).toEqual([
      'a-side: 1 lần chạy thiếu khung (50 / 100)',
    ]);
  });

  it('reads the reports of every run folder, in run order', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'replay-'));
    try {
      for (const [shard, n, total] of [
        [0, 2, 7],
        [0, 1, 6],
        [1, 1, 3],
      ] as const) {
        const d = path.join(dir, `art-${shard}`, `shard-${shard}`, `run-${n}`);
        mkdirSync(d, { recursive: true });
        const id = shard === 0 ? 'a' : 'b';
        writeFileSync(
          path.join(d, `replay-${id}.json`),
          JSON.stringify(report(id, total))
        );
        writeFileSync(path.join(d, 'replay-done.json'), '{"errors":[]}');
      }
      const runs = readRuns(dir);
      expect(runs.get('a')!.map((r) => r.reps.total)).toEqual([6, 7]);
      expect(runs.get('b')!.map((r) => r.reps.total)).toEqual([3]);
      expect(runs.has('done')).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('gives the MediaPipe gates of eval:fixtures when run on all dev clips', () => {
    const yaml = readFileSync(
      path.join(ROOT, 'tools/fixtures/manifest.yaml'),
      'utf8'
    );
    const all = planClips(yaml, clipInfos('dev'));
    const clips = new Map(
      loadClips(path.join(ROOT, 'fixtures')).map((c) => [c.id, c])
    );
    const rows = compareReplay(
      all,
      new Map(),
      clips,
      loadDefs(path.join(ROOT, 'content/exercises')),
      evaluateClip
    );
    const g = replayGates(rows, 3).mediapipe;
    // Same numbers as `yarn eval:fixtures --split dev` (R06).
    expect(g.accuracy.repClips).toBeGreaterThanOrEqual(60);
    expect(g.accuracy.negativeRuns).toBeGreaterThanOrEqual(20);
    expect(g.accuracy.negativeFalseReps).toBe(0);
  });
});

describe('ADR-0006 selection rule', () => {
  const score = (detector: string, o: Partial<AdrScores> = {}): AdrScores =>
    ({
      detector,
      c1a: 3,
      c1aDetail: [],
      c1b: 20,
      coreRepClips: 30,
      c1c: 0.8,
      c1d: 10,
      coreLabelReps: 300,
      c1bPerRun: [20, 20, 20],
      c2a: 0,
      c2b: 0,
      inferP50: 30,
      inferP95: 50,
      detectFps: 20,
      c3Pass: true,
      ...o,
    }) as AdrScores;

  it('orders by c1a, c1b, c1c, then lower c1d', () => {
    const a = score('a', { c1a: 4, c1b: 10 });
    const b = score('b', { c1a: 3, c1b: 25 });
    expect([b, a].sort(compareC1).map((s) => s.detector)).toEqual(['a', 'b']);
    const c = score('c', { c1d: 5 });
    expect(compareC1(c, score('d'))).toBeLessThan(0);
    expect(compareC1(score('e', { c1c: null }), score('f'))).toBeGreaterThan(0);
  });

  it('defines a tie with the run spread and 10 points of precision', () => {
    expect(isTie(score('a'), score('b', { c1b: 21 }))).toBe(true);
    expect(isTie(score('a'), score('b', { c1b: 22 }))).toBe(false);
    expect(isTie(score('a', { c2a: 2 }), score('b', { c1b: 22 }))).toBe(true);
    expect(isTie(score('a'), score('b', { c1c: 0.95 }))).toBe(false);
    expect(isTie(score('a'), score('b', { c1a: 4 }))).toBe(false);
  });

  it('drops C3 failures, takes the C1 leader, breaks ties for MediaPipe then p95', () => {
    expect(
      chooseDetector([
        score('mlkit', { c1b: 25 }),
        score('mp-full', { c3Pass: false, c1b: 29 }),
      ]).choice
    ).toBe('mlkit');
    expect(
      chooseDetector([score('mlkit', { c1b: 21 }), score('mp-lite')]).choice
    ).toBe('mp-lite');
    expect(
      chooseDetector([
        score('mlkit'),
        score('mp-lite', { inferP95: 40 }),
        score('mp-full', { inferP95: 70 }),
      ]).choice
    ).toBe('mp-lite');
    expect(
      chooseDetector([score('mlkit', { c1b: 25 }), score('mp-lite')]).choice
    ).toBe('mlkit');
    expect(chooseDetector([score('x', { c3Pass: false })]).choice).toBeNull();
  });

  it('scores the median run of each row for one detector', () => {
    const plan = planClips(YAML, [info('a-side')], 1, ['mp-full']);
    const rows = plan.map((p) => ({
      plan: p,
      onSetup: true,
      label: 5,
      mediapipe: null,
      runs: [6, 5, 5].map((n) => ({
        report: report(p.id, n),
        result: {
          clipId: 'a-side',
          split: 'dev' as const,
          view: 'side',
          onSetup: true,
          exercise: 'squat',
          kind: 'positive' as const,
          synthetic: false,
          mode: 'rep' as const,
          labelReps: 5,
          predReps: n,
          predValidReps: n,
          matchedReps: 5,
          falseReps: n - 5,
          missedReps: 0,
          timingErrorsMs: [],
          labelHoldMs: null,
          predHoldMs: null,
          faultHits: 0,
          faultMisses: 0,
          faultTruePos: 0,
          faultFalsePos: 0,
        },
      })),
      median: 1,
    }));
    const s = adrScores(rows, 3);
    expect(s).toMatchObject({
      detector: 'mp-full',
      c1b: 1,
      coreRepClips: 1,
      c1d: 0,
      c1bPerRun: [0, 1, 1],
      c2a: 1,
      c2b: 1,
      inferP95: 60,
      c3Pass: false,
    });
    // Squat exact; no push-up or plank clip, so their conditions fail.
    expect(s.c1aDetail).toEqual([true, true, false, false, false]);
  });
});

describe('detector landmark fixtures (R07)', () => {
  it('also keeps the landmarks of a run that counted reps on a negative clip (R08)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'replay-neg-'));
    try {
      const clipId = 'neg-mmfit-w16-rest1';
      const id = `${clipId}__pushup--mlkit`;
      const plan = [
        {
          ...planClips(YAML, [info('a-side')], 1, ['mlkit'])[0]!,
          id,
          clipId,
          exercise: 'pushup',
        },
      ];
      writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan));
      for (const [n, reps] of [
        [1, 3],
        [2, 0],
        [3, 0],
      ] as const) {
        const d = path.join(dir, `run-${n}`);
        mkdirSync(d);
        writeFileSync(
          path.join(d, `replay-${id}.json`),
          JSON.stringify(report(id, reps))
        );
        writeFileSync(
          path.join(d, `landmarks-${id}.json`),
          JSON.stringify({ meta: { id }, frames: [{ t: 0, run: n }] })
        );
      }
      keepMedianLandmarks(dir);
      expect(readdirSync(path.join(dir, 'phantom'))).toEqual([
        `${id}.run-1.json`,
      ]);
      const kept = JSON.parse(
        readFileSync(path.join(dir, 'phantom', `${id}.run-1.json`), 'utf8')
      );
      expect(kept.frames[0].run).toBe(1);
      expect(
        JSON.parse(
          readFileSync(path.join(dir, 'landmarks', `${id}.json`), 'utf8')
        ).meta.replayRun
      ).not.toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps the median run of each id and builds fixture files', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'replay-lm-'));
    const out = mkdtempSync(path.join(tmpdir(), 'replay-fx-'));
    try {
      const clipId = 'pushup-mendeley-s001-bad-side';
      const plan = [
        {
          ...planClips(YAML, [info('a-side')], 1, ['mp-full'])[0]!,
          id: `${clipId}--mp-full`,
          clipId,
          exercise: 'pushup',
          offsetMs: 4000,
        },
      ];
      writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan));
      for (const [n, reps] of [
        [1, 9],
        [2, 7],
        [3, 8],
      ] as const) {
        const d = path.join(dir, `run-${n}`);
        mkdirSync(d);
        writeFileSync(
          path.join(d, `replay-${plan[0]!.id}.json`),
          JSON.stringify(report(plan[0]!.id, reps))
        );
        writeFileSync(
          path.join(d, `landmarks-${plan[0]!.id}.json`),
          JSON.stringify({
            meta: {
              id: plan[0]!.id,
              exercise: 'pushup',
              detector: 'mp-full',
              extractor: { tool: 'mediapipe-tasks-vision', model: 'full' },
              video: { width: 640, height: 360, rotation: 0, fps: 30 },
            },
            frames: [
              { t: 0, run: n },
              { t: 33, run: n },
            ],
          })
        );
      }
      keepMedianLandmarks(dir);
      const kept = JSON.parse(
        readFileSync(path.join(dir, 'landmarks', `${plan[0]!.id}.json`), 'utf8')
      );
      // Reps 9, 7, 8: the median is run 3.
      expect(kept.meta.replayRun).toBe(3);
      expect(kept.frames[0].run).toBe(3);
      expect(
        readdirSync(path.join(dir, 'run-1')).some((f) =>
          f.startsWith('landmarks-')
        )
      ).toBe(false);
      const written = writeDetectorFixtures(dir, out, 'abc');
      expect(written).toEqual([
        path.join(out, 'pushup', `${clipId}.mp-full.landmarks.json`),
      ]);
      const fx = JSON.parse(readFileSync(written[0]!, 'utf8'));
      expect(fx.frames.map((f: { t: number }) => f.t)).toEqual([4000, 4033]);
      expect(fx.meta.source.license).toBe('CC BY 4.0');
      expect(fx.meta.extractor).toMatchObject({
        detector: 'mp-full',
        replayRun: 3,
        commit: 'abc',
        offsetMs: 4000,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(out, { recursive: true, force: true });
    }
  });
});
