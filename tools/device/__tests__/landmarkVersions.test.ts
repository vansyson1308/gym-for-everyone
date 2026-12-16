import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from '@jest/globals';
import {
  clipSetDigest,
  compareDirs,
  compareFrames,
  envMarkdown,
  family,
  type VFrame,
} from '../landmarkVersions';

const frame = (t: number, dx = 0, v = 0.9): VFrame => ({
  t,
  lm: Array.from({ length: 33 }, (_, i) =>
    i <= 10 ? { x: 0, y: 0, v: 0 } : { x: 0.5 + dx, y: i * 0.02, v }
  ),
});

describe('landmark versions (R12 part D, QC-R11 "Còn hở" 1)', () => {
  it('finds the first differing frame and the size of the difference', () => {
    const a = [frame(0), frame(33), frame(66), frame(99)];
    const b = [frame(0), frame(33), frame(66, 0.02), frame(99, 0.01)];
    const d = compareFrames(a, b);
    expect(d.identical).toBe(false);
    expect(d.first).toBe(2);
    expect(d.firstT).toBe(66);
    expect(d.differing).toBe(2);
    expect(d.max).toBeCloseTo(0.02, 9);
    expect(compareFrames(a, a).identical).toBe(true);
    // A visibility change counts too; face points (0–10) do not.
    expect(compareFrames([frame(0)], [frame(0, 0, 0.5)]).max).toBeCloseTo(
      0.4,
      9
    );
  });

  it('groups clips by source family', () => {
    expect(family('squat-mendeley-s001-good-side')).toBe('Mendeley');
    expect(family('squat-mmfit-w05-s1')).toBe('MM-Fit');
    expect(family('neg-walk-01')).toBe('khác');
  });

  it('digests a clip set independently of line order', () => {
    const a = clipSetDigest('bb  b.mp4\naa  a.mp4\n');
    const b = clipSetDigest('aa  a.mp4\nbb  b.mp4');
    expect(a).toEqual(b);
    expect(a.clips).toBe(2);
    expect(clipSetDigest('aa  a.mp4\ncc  b.mp4').digest).not.toBe(a.digest);
  });

  it('compares two fixture folders and reports the runner table', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gfe-lv-'));
    try {
      const write = (sub: string, id: string, frames: VFrame[]) => {
        mkdirSync(path.join(dir, sub, 'squat'), { recursive: true });
        writeFileSync(
          path.join(dir, sub, 'squat', `${id}.mp-full.landmarks.json`),
          JSON.stringify({ frames })
        );
      };
      write('a', 'squat-mendeley-x', [frame(0), frame(33)]);
      write('b', 'squat-mendeley-x', [frame(0), frame(33, 0.01)]);
      write('a', 'squat-mmfit-y', [frame(0)]);
      write('b', 'squat-mmfit-y', [frame(0)]);
      const r = compareDirs(path.join(dir, 'a'), path.join(dir, 'b'));
      expect(r.compared).toBe(2);
      expect(r.identical).toBe(1);
      expect(r.markdown).toContain('| squat-mendeley-x | 2 | 1 (33) | 1 |');

      const rep = path.join(dir, 'rep', 'device-replay-shard-0-abc', 'shard-0');
      mkdirSync(rep, { recursive: true });
      writeFileSync(
        path.join(rep, 'runner.json'),
        JSON.stringify({
          cpuModel: 'AMD EPYC 7763',
          flags: 'avx2 fma',
          hostThreads: 4,
          avdCores: '2',
          emulator: 'Android emulator version 35.1',
          systemImage: 'android-34 google_apis x86_64 rev 14',
          runnerImage: 'ubuntu26 20261129.15',
        })
      );
      writeFileSync(path.join(rep, 'clips.sha256'), 'aa  a.mp4\n');
      const env = envMarkdown(path.join(dir, 'rep'));
      expect(env).toContain('| 0 | AMD EPYC 7763 | avx2 fma | 4 | 2 |');
      expect(env).toContain(clipSetDigest('aa  a.mp4').digest);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
