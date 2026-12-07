import { describe, expect, it } from '@jest/globals';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { CUT_SPEC } from '../replayLib';

const ROOT = path.resolve(__dirname, '../../..');
const SCRIPT = path.join(ROOT, 'tools/device/prepare-clips.sh');

describe('prepare-clips.sh incremental cache (R08)', () => {
  it('uses the same cut spec as replayLib', () => {
    expect(readFileSync(SCRIPT, 'utf8')).toContain(`SPEC="${CUT_SPEC}"`);
  });

  it('reuses clips cut the same way, drops old ones, downloads nothing', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gfe-clips-'));
    try {
      const clips = path.join(dir, 'clips');
      execFileSync('mkdir', ['-p', clips]);
      // An unreachable URL: the run fails if it tries to download.
      const url = 'http://127.0.0.1:9/never';
      const plan = [
        { file: 'a.mp4', url, sha256: 'aa', cut: { startS: 1, endS: 5 } },
        { file: 'b.mp4', url, sha256: 'aa', cut: null },
      ];
      writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan));
      for (const f of ['a.mp4', 'b.mp4', 'old.mp4']) {
        writeFileSync(path.join(clips, f), 'x');
      }
      writeFileSync(
        path.join(clips, 'cuts.txt'),
        [
          `a.mp4 aa 1 5 ${CUT_SPEC}`,
          `b.mp4 aa null null ${CUT_SPEC}`,
          `old.mp4 bb 0 3 ${CUT_SPEC}`,
          '',
        ].join('\n')
      );
      const out = execFileSync(
        'bash',
        [SCRIPT, path.join(dir, 'plan.json'), clips, path.join(dir, 'work')],
        { encoding: 'utf8' }
      );
      expect(out).toContain('drop old.mp4');
      expect(out).toContain('0 sources downloaded, 1 reused');
      expect(existsSync(path.join(clips, 'old.mp4'))).toBe(false);
      expect(readFileSync(path.join(clips, 'cuts.txt'), 'utf8')).not.toContain(
        'old.mp4'
      );
      expect(readFileSync(path.join(clips, 'clips.sha256'), 'utf8')).toMatch(
        /a\.mp4[\s\S]*b\.mp4/
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('downloads again when a window changed', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gfe-clips-'));
    try {
      const clips = path.join(dir, 'clips');
      execFileSync('mkdir', ['-p', clips]);
      const url = 'http://127.0.0.1:9/never';
      const plan = [
        { file: 'a.mp4', url, sha256: 'aa', cut: { startS: 1.2, endS: 5 } },
      ];
      writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan));
      writeFileSync(path.join(clips, 'a.mp4'), 'x');
      writeFileSync(path.join(clips, 'cuts.txt'), `a.mp4 aa 0 5 ${CUT_SPEC}\n`);
      let out = '';
      try {
        execFileSync(
          'bash',
          [SCRIPT, path.join(dir, 'plan.json'), clips, path.join(dir, 'work')],
          {
            encoding: 'utf8',
            env: {
              ...process.env,
              ALLOW_MISSING_SOURCES: '1',
              CLIP_RETRIES: '0',
            },
            stdio: 'pipe',
          }
        );
      } catch (e) {
        out = String((e as { stdout?: string }).stdout ?? '');
      }
      // The stale cut is gone even though the download failed, and the run
      // fails (no clip left) instead of replaying the old window.
      expect(existsSync(path.join(clips, 'a.mp4'))).toBe(false);
      expect(out).toContain(`download ${url}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('prepare-clips.sh bootstrap from a cache without cuts.txt', () => {
  const hasFfmpeg = (() => {
    try {
      execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  })();
  (hasFfmpeg ? it : it.skip)(
    'adopts a clip of the planned length and cuts a changed one again',
    () => {
      const dir = mkdtempSync(path.join(tmpdir(), 'gfe-clips-'));
      try {
        const clips = path.join(dir, 'clips');
        execFileSync('mkdir', ['-p', clips]);
        const mk = (f: string, s: number) =>
          execFileSync('ffmpeg', [
            '-v',
            'error',
            '-f',
            'lavfi',
            '-i',
            `color=c=black:s=64x64:d=${s}`,
            '-c:v',
            'libx264',
            '-pix_fmt',
            'yuv420p',
            path.join(clips, f),
          ]);
        mk('same.mp4', 2);
        mk('moved.mp4', 2);
        mk('whole.mp4', 1);
        const url = 'http://127.0.0.1:9/never';
        const plan = [
          { file: 'same.mp4', url, sha256: 'aa', cut: { startS: 3, endS: 5 } },
          { file: 'whole.mp4', url, sha256: 'aa', cut: null },
          {
            file: 'moved.mp4',
            url: `${url}2`,
            sha256: 'bb',
            cut: { startS: 1, endS: 4 },
          },
        ];
        writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan));
        let out = '';
        try {
          out = execFileSync(
            'bash',
            [
              SCRIPT,
              path.join(dir, 'plan.json'),
              clips,
              path.join(dir, 'work'),
            ],
            {
              encoding: 'utf8',
              env: {
                ...process.env,
                ALLOW_MISSING_SOURCES: '1',
                CLIP_RETRIES: '0',
              },
              stdio: 'pipe',
            }
          );
        } catch (e) {
          out = String((e as { stdout?: string }).stdout ?? '');
        }
        expect(out).toContain('adopt same.mp4');
        expect(out).toContain('adopt whole.mp4');
        expect(out).not.toContain('adopt moved.mp4');
        expect(out).not.toContain(`download ${url}\n`);
        expect(out).toContain(`download ${url}2`);
        expect(existsSync(path.join(clips, 'same.mp4'))).toBe(true);
        expect(existsSync(path.join(clips, 'moved.mp4'))).toBe(false);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  );
});

describe('replay-clips job keeps a cold download alive (R09)', () => {
  const wf = readFileSync(
    path.join(ROOT, '.github/workflows/device.yml'),
    'utf8'
  );
  const job = wf.slice(
    wf.indexOf('  replay-clips:'),
    wf.indexOf('  device-replay-shard:')
  );
  const minutes = (text: string) =>
    [...text.matchAll(/timeout-minutes: (\d+)/g)].map((m) => Number(m[1]));

  it('times the download step out before the job, with room for ~70 minutes', () => {
    const [jobLimit, stepLimit] = minutes(job);
    expect(stepLimit).toBeGreaterThanOrEqual(90);
    expect(jobLimit).toBeGreaterThan(stepLimit! + 10);
  });

  it('saves the clips cut so far on failure and on cancel', () => {
    const save = job.slice(job.indexOf('Save clips cut so far'));
    expect(save).toMatch(/if: \(failure\(\) \|\| cancelled\(\)\)/);
  });
});
