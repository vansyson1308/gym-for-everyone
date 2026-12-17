import { describe, expect, it } from '@jest/globals';
import {
  lumaSpread,
  probeMarkdown,
  sourcesOf,
  type ProbeLine,
} from '../probeSources';
import type { PlannedClip } from '../replayLib';

describe('lumaSpread', () => {
  it('counts samples outside 16..235 per frame', () => {
    // Two 2×2 frames: one with a black and a superwhite sample, one clean.
    const raw = new Uint8Array([0, 16, 235, 240, 100, 100, 100, 100]);
    const s = lumaSpread(raw, 2, 2);
    expect(s).toEqual({
      frames: 2,
      n: 8,
      below16: 1,
      above235: 1,
      maxFrameOut: 0.5,
      min: 0,
      max: 240,
    });
  });

  it('ignores a trailing partial frame', () => {
    expect(lumaSpread(new Uint8Array([10, 10, 10, 10, 10]), 2, 2).frames).toBe(
      1
    );
  });
});

describe('sourcesOf', () => {
  const clip = (id: string, clipId: string, url: string) =>
    ({
      id,
      clipId,
      url,
      exercise: 'squat',
      file: `${id}.mp4`,
    }) as unknown as PlannedClip;

  it('groups clean clips by source, once each', () => {
    const m = sourcesOf([
      clip('a', 'a', 'u1'),
      clip('a.dark', 'a', 'u1'),
      clip('b', 'b', 'u1'),
      clip('a', 'a', 'u1'),
      clip('c', 'c', 'u2'),
    ]);
    expect([...m.keys()]).toEqual(['u1', 'u2']);
    expect(m.get('u1')!.map((c) => c.clipId)).toEqual(['a', 'b']);
  });
});

describe('probeMarkdown', () => {
  it('pools the clips of a source and counts groups', () => {
    const tags = (range: string) => ({
      codec: 'h264',
      pixFmt: range === 'pc' ? 'yuvj420p' : 'yuv420p',
      range,
      matrix: 'bt470bg',
      transfer: 'unknown',
      primaries: 'unknown',
      width: 2,
      height: 2,
    });
    const spread = (b: number) => ({
      frames: 1,
      n: 4,
      below16: b,
      above235: 0,
      maxFrameOut: b / 4,
      min: b ? 0 : 20,
      max: 200,
    });
    const lines: ProbeLine[] = [
      { kind: 'source', url: 'u1', clips: ['a'], tags: tags('pc') },
      { kind: 'clip', url: 'u1', clipId: 'a', startS: 0, spread: spread(2) },
      { kind: 'source', url: 'u2', clips: ['b'], tags: tags('tv') },
      { kind: 'clip', url: 'u2', clipId: 'b', startS: 0, spread: spread(0) },
      { kind: 'source', url: 'u3', clips: ['c'], tags: tags('unknown') },
      { kind: 'error', url: 'u4', error: 'boom' },
    ];
    const md = probeMarkdown(lines);
    expect(md).toContain(
      '| a | 1 | h264 | yuvj420p | pc | bt470bg | unknown | 50.000 | 0.000 | 50.000 | 0–200 |'
    );
    expect(md).toContain(
      'full (pc): 1; limited (tv): 1; không khai báo: 1; lỗi: 1.'
    );
  });
});
