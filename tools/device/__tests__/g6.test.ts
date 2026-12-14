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
import {
  clipInfos,
  framesHash,
  keepMedianLandmarks,
  readKeptHashes,
} from '../replay';
import {
  clipsCacheKey,
  DEGRADE_PROFILES,
  degradeRunsMarkdown,
  fixtureDetector,
  g6Markdown,
  g6Problems,
  planClips,
  type AppReplayReport,
  type ClipInfo,
  type PlannedClip,
} from '../replayLib';

const YAML = `videos:
  - id: a-side
    url: https://example.org/a
    license: CC BY 4.0
    exercise: squat
    view: side
    trim: null
    sha256: aaa
  - id: n-side
    url: https://example.org/n
    license: CC BY 4.0
    exercise: _negative
    view: side
    trim: [10, 40]
    sha256: nnn
`;
const info = (id: string, extra: Partial<ClipInfo> = {}): ClipInfo => ({
  id,
  durationMs: 10000,
  exercises: ['squat'],
  ...extra,
});

describe('G6 plan (R10)', () => {
  it('adds one run per level for G6 clips, same clip file and cache key', () => {
    const clips = [
      info('a-side', { g6: true }),
      info('n-side', { exercises: ['squat', 'pushup'], g6: true }),
    ];
    const plain = planClips(YAML, clips, 2, ['mp-full']);
    const plan = planClips(YAML, clips, 2, ['mp-full'], ['15', '10', '7.5']);
    const g6 = plan.filter((p) => p.g6);
    expect(g6.map((p) => p.id).sort()).toEqual(
      [
        'a-side--g6-10',
        'a-side--g6-15',
        'a-side--g6-7.5',
        'n-side--g6-10',
        'n-side--g6-15',
        'n-side--g6-7.5',
      ].sort()
    );
    // One run per level, whatever the exercises (landmarks do not depend on them).
    expect(g6.filter((p) => p.clipId === 'n-side')).toHaveLength(3);
    expect(g6.every((p) => p.file === `${p.clipId}.mp4`)).toBe(true);
    expect(plan.filter((p) => !p.g6)).toHaveLength(plain.length);
    expect(clipsCacheKey(plan)).toBe(clipsCacheKey(plain));
    expect(
      planClips(YAML, [info('a-side')], 1, ['mp-full'], ['10'])
    ).toHaveLength(1);
  });

  it('names G6 fixtures after the detector and level', () => {
    expect(fixtureDetector({ detector: 'mp-full', g6: '10' })).toBe(
      'mp-full-g6-10'
    );
    expect(fixtureDetector({ detector: 'mp-full' })).toBe('mp-full');
  });

  it('marks the core group on its setup and every negative clip for G6', () => {
    const infos = clipInfos('dev');
    const by = new Map(infos.map((c) => [c.id, c]));
    expect(by.get('squat-mendeley-s004-good-side')?.g6).toBe(true);
    expect(by.get('pushup-mendeley-s002-good-side')?.g6).toBe(true);
    expect(by.get('neg-mmfit-w19-enter-floor')?.g6).toBe(true);
    // Not core, or core off its setup: no G6 run.
    expect(by.get('situp-mmfit-w20-s1')?.g6).toBe(false);
    expect(by.get('squat-wmc-fitnessscape-a')?.g6).toBe(false);
  });
});

describe('G6 table (R10)', () => {
  const plan: PlannedClip[] = [
    {
      id: 'a--g6-10',
      clipId: 'a',
      exercise: 'squat',
      detector: 'mp-full',
      view: 'side',
      url: 'u',
      sha256: 's',
      cut: null,
      offsetMs: 0,
      durationS: 10,
      file: 'a.mp4',
      shard: 0,
      g6: '10',
    },
  ];
  const rep = (decoded: number, detected: number): AppReplayReport => ({
    id: 'a--g6-10',
    exercise: 'squat',
    frames: detected,
    framesWithPose: detected,
    video: { durationMs: 10000, fps: 30 },
    reps: { total: 0, valid: 0, partial: 0 },
    g6: { level: '10', decoded, detected },
    perf: { detectFps: 10, inferP50: 1, inferP95: 1, decodeP50: 1, jsP95: 1 },
  });

  it('passes complete, identical runs and reports the detected share', () => {
    const reports = new Map([
      ['a--g6-10', [rep(300, 100), rep(300, 100), rep(300, 100)]],
    ]);
    const hashes = new Map([['a--g6-10', ['h', 'h', 'h']]]);
    expect(g6Problems(plan, reports, hashes, 3)).toEqual([]);
    const md = g6Markdown(plan, reports, hashes, 3);
    expect(md).toContain('| 10 | 1 | 1/1 | 1/1 | 300 | 100 | 0.333 |');
  });

  it('flags missing runs, short decodes and runs that differ', () => {
    const reports = new Map([['a--g6-10', [rep(300, 100), rep(200, 70)]]]);
    expect(g6Problems(plan, reports, new Map(), 3)[0]).toMatch(/2\/3/);
    const three = new Map([
      ['a--g6-10', [rep(300, 100), rep(200, 70), rep(300, 100)]],
    ]);
    const p = g6Problems(
      plan,
      three,
      new Map([['a--g6-10', ['h', 'x', 'h']]]),
      3
    );
    expect(p.join(' ')).toMatch(/thiếu khung/);
    expect(p.join(' ')).toMatch(/khác nhau/);
  });

  it('keeps one hash per run with the median landmarks', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'g6-'));
    try {
      writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan));
      const doc = { meta: { id: 'a' }, frames: [{ t: 0, lm: [] }] };
      for (const n of [1, 2, 3]) {
        const r = path.join(dir, `run-${n}`);
        mkdirSync(r);
        writeFileSync(
          path.join(r, 'replay-a--g6-10.json'),
          JSON.stringify(rep(300, 100))
        );
        writeFileSync(
          path.join(r, 'landmarks-a--g6-10.json'),
          JSON.stringify(doc)
        );
      }
      keepMedianLandmarks(dir);
      const kept = JSON.parse(
        readFileSync(path.join(dir, 'landmarks', 'a--g6-10.json'), 'utf8')
      );
      expect(kept.meta.runHashes).toEqual([
        framesHash(doc),
        framesHash(doc),
        framesHash(doc),
      ]);
      expect(readKeptHashes(dir).get('a--g6-10')).toHaveLength(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('degraded replays (R11 part D)', () => {
  const clips = [
    info('a-side', { g6: true }),
    info('n-side', { exercises: ['squat', 'pushup'], g6: true }),
  ];

  it('adds one run per profile for G6 clips, with its own file', () => {
    const plain = planClips(YAML, clips, 2, ['mp-full'], ['10']);
    const plan = planClips(
      YAML,
      clips,
      2,
      ['mp-full'],
      ['10'],
      ['dark', 'blur']
    );
    const deg = plan.filter((p) => p.degrade);
    expect(deg.map((p) => p.id).sort()).toEqual([
      'a-side--deg-blur',
      'a-side--deg-dark',
      'n-side--deg-blur',
      'n-side--deg-dark',
    ]);
    expect(deg.find((p) => p.id === 'a-side--deg-dark')).toMatchObject({
      file: 'a-side.dark.mp4',
      clipId: 'a-side',
      degrade: { profile: 'dark', vf: DEGRADE_PROFILES.dark },
    });
    expect(deg.every((p) => p.g6 === undefined)).toBe(true);
    expect(plan.filter((p) => !p.degrade)).toHaveLength(plain.length);
    // New files, so a new clip cache key; the clean clips keep theirs.
    expect(clipsCacheKey(plan)).not.toBe(clipsCacheKey(plain));
    expect(
      planClips(YAML, [info('a-side')], 1, ['mp-full'], [], ['dark'])
    ).toHaveLength(1);
    expect(() => planClips(YAML, clips, 1, ['mp-full'], [], ['fog'])).toThrow(
      /unknown degrade profile fog/
    );
  });

  it('names degraded fixtures after the detector and profile', () => {
    expect(
      fixtureDetector({
        detector: 'mp-full',
        degrade: { profile: 'dark', vf: 'x' },
      })
    ).toBe('mp-full-deg-dark');
  });

  it('keeps every filter chain free of spaces (cuts.txt records)', () => {
    for (const vf of Object.values(DEGRADE_PROFILES)) {
      expect(vf).not.toMatch(/\s/);
    }
  });

  it('tables reports and frames with a person, never as a failure', () => {
    const plan = planClips(YAML, clips, 1, ['mp-full'], [], ['dark']).filter(
      (p) => p.degrade
    );
    const rep = (id: string, framesWithPose: number) =>
      ({ id, frames: 100, framesWithPose }) as AppReplayReport;
    const md = degradeRunsMarkdown(
      plan,
      new Map([
        ['a-side--deg-dark', [rep('a-side--deg-dark', 90), rep('a', 90)]],
        ['n-side--deg-dark', [rep('n-side--deg-dark', 40)]],
      ]),
      2
    );
    expect(md).toContain('| dark | 2 | 1 | 130 / 200 |');
  });
});
