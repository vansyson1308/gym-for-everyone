import { describe, expect, it } from '@jest/globals';
import {
  mkdirSync,
  mkdtempSync,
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
import { clipInfos, readRuns } from '../replay';
import {
  assignShards,
  clipsCacheKey,
  compareReplay,
  licenceAllowed,
  pipelineProblems,
  planClips,
  predictionOf,
  replayGates,
  replayMarkdown,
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

  it('cuts to the trim plus the label window and maps app time back', () => {
    const [p] = planClips(YAML, [
      info('d-session', { window: { fromMs: 2000, toMs: 25000 } }),
    ]);
    // Fixture t = 0 is the trim start; the window is on top of it.
    expect(p!.cut).toEqual({ startS: 102.5, endS: 125.5 });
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
    expect(md).toContain('| a-side | squat | side | 5 | 0 | 4 / 5 / 6 | 0 |');
    expect(md).toContain('ML Kit (app, trung vị 3 lần; min–max)');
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
