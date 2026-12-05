import { describe, expect, it } from '@jest/globals';
import {
  clipsCacheKey,
  compareReplay,
  planClips,
  replayMarkdown,
  type AppReplayReport,
} from '../replayLib';

const YAML = `clips:
  - id: a-side
    url: https://example.org/a
    license: CC BY 4.0
    exercise: squat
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
`;

const report = (id: string, total: number): AppReplayReport => ({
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
});

describe('replay clip plan', () => {
  it('reads url, sha256 and exercise and allows only CC BY / CC0', () => {
    expect(planClips(YAML, ['a-side'])).toEqual([
      {
        id: 'a-side',
        exercise: 'squat',
        url: 'https://example.org/a',
        sha256: 'aaa',
        file: 'a-side.mp4',
      },
    ]);
    expect(() => planClips(YAML, ['b-side'])).toThrow(/not allowed/);
    expect(() => planClips(YAML, ['c-side'])).toThrow(/sha256/);
    expect(() => planClips(YAML, ['zzz'])).toThrow(/not in the fixture/);
  });

  it('changes the cache key when a hash changes', () => {
    const p = planClips(YAML, ['a-side']);
    const k1 = clipsCacheKey(p);
    expect(k1).toMatch(/^replay-clips-[0-9a-f]{16}$/);
    expect(clipsCacheKey(p)).toBe(k1);
    expect(clipsCacheKey([{ ...p[0]!, sha256: 'other' }])).not.toBe(k1);
  });
});

describe('replay comparison', () => {
  it('computes differences and marks missing reports', () => {
    const plan = planClips(YAML, ['a-side']);
    const missing = compareReplay(plan, new Map(), new Map(), new Map());
    expect(missing[0]).toMatchObject({ app: null, label: null });
    const md = replayMarkdown(missing, 'abc');
    expect(md).toContain('KHÔNG ĐẠT');
    expect(md).toContain('Thiếu báo cáo: a-side');

    const rows = compareReplay(
      plan,
      new Map([['a-side', report('a-side', 9)]]),
      new Map(),
      new Map()
    );
    expect(rows[0]).toMatchObject({
      app: 9,
      appValid: 8,
      appPartial: 1,
      poseRatio: 0.9,
      appMinusLabel: null,
    });
    const ok = replayMarkdown(rows);
    expect(ok).toContain('# device-replay — ĐẠT');
    expect(ok).toContain('| a-side | – | 9 | 8 / 1 | – | – | – | 90% |');
    expect(ok).toContain('40 / 60');
  });
});

describe('replay gate', () => {
  it('fails a clip where the detector never sees the person', () => {
    const plan = planClips(YAML, ['a-side']);
    const blind = { ...report('a-side', 0), framesWithPose: 0 };
    const md = replayMarkdown(
      compareReplay(plan, new Map([['a-side', blind]]), new Map(), new Map())
    );
    expect(md).toContain('KHÔNG ĐẠT');
    expect(md).toContain('không thấy người ở khung nào: a-side');
  });
});
