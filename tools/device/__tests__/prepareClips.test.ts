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
import { chmodSync } from 'node:fs';
import { CUT_SPEC, DEGRADE_PROFILES } from '../replayLib';

const ROOT = path.resolve(__dirname, '../../..');
const SCRIPT = path.join(ROOT, 'tools/device/prepare-clips.sh');

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
/**
 * Two tests cut real clips. CI installs ffmpeg for them (ci.yml, job test);
 * where it is missing they are skipped and their name says why (QC-R22 4.3).
 */
const itWithFfmpeg = (name: string, fn: () => void) =>
  (hasFfmpeg ? it : it.skip)(
    hasFfmpeg ? name : `${name} [skipped: no ffmpeg on this machine]`,
    fn
  );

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

describe('prepare-clips.sh digest table (R14)', () => {
  it('cuts again a cached clip whose bytes differ from the table', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gfe-clips-'));
    try {
      const clips = path.join(dir, 'clips');
      execFileSync('mkdir', ['-p', clips]);
      const ok = 'http://127.0.0.1:9/ok';
      const bad = 'http://127.0.0.1:9/bad';
      const plan = [
        { file: 'good.mp4', url: ok, sha256: 'aa', cut: null },
        { file: 'stale.mp4', url: bad, sha256: 'bb', cut: null },
        { file: 'new.mp4', url: ok, sha256: 'aa', cut: { startS: 0, endS: 1 } },
      ];
      writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan));
      writeFileSync(path.join(clips, 'good.mp4'), 'good');
      writeFileSync(path.join(clips, 'stale.mp4'), 'old bytes');
      writeFileSync(path.join(clips, 'new.mp4'), 'unlisted');
      writeFileSync(
        path.join(clips, 'cuts.txt'),
        [
          `good.mp4 aa null null ${CUT_SPEC}`,
          `stale.mp4 bb null null ${CUT_SPEC}`,
          `new.mp4 aa 0 1 ${CUT_SPEC}`,
          '',
        ].join('\n')
      );
      const sha = (t: string) =>
        execFileSync('sha256sum', { input: t, encoding: 'utf8' }).split(' ')[0];
      const table = path.join(dir, 'clips.sha256');
      writeFileSync(
        table,
        `${sha('good')}  good.mp4\n${sha('new bytes')}  stale.mp4\n`
      );
      try {
        execFileSync(
          'bash',
          [SCRIPT, path.join(dir, 'plan.json'), clips, path.join(dir, 'work')],
          {
            encoding: 'utf8',
            env: {
              ...process.env,
              CLIP_DIGESTS: table,
              ALLOW_MISSING_SOURCES: '1',
              CLIP_RETRIES: '0',
              SHA_RETRIES: '1',
            },
            stdio: 'pipe',
          }
        );
      } catch {
        // The stale clip's source cannot be downloaded here: the run fails.
      }
      // The stale clip is dropped and its source asked for again; the clip
      // that matches the table and the one it does not list are kept.
      expect(existsSync(path.join(clips, 'stale.mp4'))).toBe(false);
      expect(readFileSync(path.join(clips, 'cuts.txt'), 'utf8')).not.toContain(
        'stale.mp4'
      );
      expect(readFileSync(path.join(clips, 'good.mp4'), 'utf8')).toBe('good');
      expect(readFileSync(path.join(clips, 'new.mp4'), 'utf8')).toBe(
        'unlisted'
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('prepare-clips.sh bootstrap from a cache without cuts.txt', () => {
  itWithFfmpeg(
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

describe('prepare-clips.sh generation B (R14 holdout meter)', () => {
  itWithFfmpeg(
    'cuts every clip twice from one download, degraded B from clean B',
    () => {
      const dir = mkdtempSync(path.join(tmpdir(), 'gfe-clips-'));
      try {
        const src = path.join(dir, 'source.mp4');
        execFileSync('ffmpeg', [
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'testsrc=s=96x64:d=3',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          src,
        ]);
        const sha = execFileSync('sha256sum', [src], { encoding: 'utf8' })
          .split(' ')[0]!
          .trim();
        const url = `file://${src}`;
        const cut = { startS: 0.5, endS: 2 };
        const plan = [
          { file: 'c.mp4', clipId: 'c', url, sha256: sha, cut },
          {
            file: 'c.dark.mp4',
            clipId: 'c',
            url,
            sha256: sha,
            cut,
            degrade: { profile: 'dark', vf: DEGRADE_PROFILES.dark },
          },
        ];
        writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan));
        const a = path.join(dir, 'a');
        const b = path.join(dir, 'b');
        const out = execFileSync(
          'bash',
          [SCRIPT, path.join(dir, 'plan.json'), a, path.join(dir, 'work')],
          {
            encoding: 'utf8',
            env: { ...process.env, GEN_B_DIR: b, CLIP_RETRIES: '0' },
            stdio: 'pipe',
          }
        );
        expect(out.match(/^download /gm)).toHaveLength(1);
        for (const d of [a, b]) {
          expect(existsSync(path.join(d, 'c.mp4'))).toBe(true);
          expect(existsSync(path.join(d, 'c.dark.mp4'))).toBe(true);
          expect(readFileSync(path.join(d, 'clips.sha256'), 'utf8')).toMatch(
            /c\.dark\.mp4/
          );
        }
        expect(readFileSync(path.join(b, 'cut-tools.txt'), 'utf8')).toMatch(
          /generation B/
        );
        // B is a second-generation encode of A: other bytes (R14 rehearsal).
        expect(readFileSync(path.join(b, 'c.mp4'))).not.toEqual(
          readFileSync(path.join(a, 'c.mp4'))
        );
        expect(out).toMatch(
          /generation B: 0 of 2 clips byte-identical to generation A/
        );
        // B must start empty.
        expect(() =>
          execFileSync(
            'bash',
            [SCRIPT, path.join(dir, 'plan.json'), a, path.join(dir, 'work')],
            {
              env: { ...process.env, GEN_B_DIR: b, CLIP_RETRIES: '0' },
              stdio: 'pipe',
            }
          )
        ).toThrow();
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

describe('prepare-clips.sh degraded clips (R11 part D)', () => {
  /** An ffmpeg stand-in: copies -i to the output and logs the -vf chain. */
  function fakeFfmpeg(bin: string, log: string): void {
    execFileSync('mkdir', ['-p', bin]);
    const f = path.join(bin, 'ffmpeg');
    writeFileSync(
      f,
      [
        '#!/usr/bin/env bash',
        'in=""; vf=""; prev=""',
        'for a in "$@"; do',
        '  [ "$prev" = "-i" ] && in=$a',
        '  [ "$prev" = "-vf" ] && vf=$a',
        '  prev=$a; out=$a',
        'done',
        `echo "$vf" >> "${log}"`,
        'cp "$in" "$out"',
        '',
      ].join('\n')
    );
    chmodSync(f, 0o755);
  }

  it('makes each degraded clip from the cut clip, once, without downloading', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gfe-clips-'));
    try {
      const clips = path.join(dir, 'clips');
      const bin = path.join(dir, 'bin');
      const log = path.join(dir, 'ffmpeg.log');
      execFileSync('mkdir', ['-p', clips]);
      fakeFfmpeg(bin, log);
      const url = 'http://127.0.0.1:9/never';
      const cut = { startS: 1, endS: 5 };
      const deg = (profile: string) => ({
        file: `a.${profile}.mp4`,
        clipId: 'a',
        url,
        sha256: 'aa',
        cut,
        degrade: { profile, vf: DEGRADE_PROFILES[profile]! },
      });
      const plan = [
        { file: 'a.mp4', clipId: 'a', url, sha256: 'aa', cut },
        deg('dark'),
        deg('blur'),
        deg('blur'),
      ];
      writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan));
      writeFileSync(path.join(clips, 'a.mp4'), 'clean');
      writeFileSync(path.join(clips, 'cuts.txt'), `a.mp4 aa 1 5 ${CUT_SPEC}\n`);
      const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
      const run = () =>
        execFileSync(
          'bash',
          [SCRIPT, path.join(dir, 'plan.json'), clips, path.join(dir, 'work')],
          { encoding: 'utf8', env }
        );
      let out = run();
      expect(out).toContain('0 sources downloaded, 1 reused');
      expect(out).toContain('degrade a.dark.mp4 (dark)');
      expect(out).toContain('degrade a.blur.mp4 (blur)');
      expect(readFileSync(path.join(clips, 'a.dark.mp4'), 'utf8')).toBe(
        'clean'
      );
      // One encode per degraded file (in file name order).
      expect(readFileSync(log, 'utf8').trim().split('\n')).toEqual([
        DEGRADE_PROFILES.blur,
        DEGRADE_PROFILES.dark,
      ]);
      const cuts = readFileSync(path.join(clips, 'cuts.txt'), 'utf8');
      expect(cuts).toContain(
        `a.dark.mp4 aa 1 5 ${CUT_SPEC}+dark:${DEGRADE_PROFILES.dark}`
      );
      expect(readFileSync(path.join(clips, 'clips.sha256'), 'utf8')).toMatch(
        /a\.blur\.mp4[\s\S]*a\.dark\.mp4[\s\S]*a\.mp4/
      );
      // Second run: nothing to make.
      out = run();
      expect(out).not.toContain('degrade ');
      // A changed filter chain makes that clip again.
      plan[1] = { ...deg('dark'), degrade: { profile: 'dark', vf: 'null' } };
      writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan));
      out = run();
      expect(out).toContain('degrade a.dark.mp4 (dark)');
      expect(out).not.toContain('degrade a.blur.mp4');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails when the clean clip is missing', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gfe-clips-'));
    try {
      const clips = path.join(dir, 'clips');
      const bin = path.join(dir, 'bin');
      execFileSync('mkdir', ['-p', clips]);
      fakeFfmpeg(bin, path.join(dir, 'ffmpeg.log'));
      const plan = [
        {
          file: 'z.dark.mp4',
          clipId: 'z',
          url: 'http://127.0.0.1:9/never',
          sha256: 'zz',
          cut: null,
          degrade: { profile: 'dark', vf: 'null' },
        },
      ];
      writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan));
      let failed = false;
      try {
        execFileSync(
          'bash',
          [SCRIPT, path.join(dir, 'plan.json'), clips, path.join(dir, 'work')],
          {
            encoding: 'utf8',
            env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
            stdio: 'pipe',
          }
        );
      } catch (e) {
        failed = true;
        expect(String((e as { stdout?: string }).stdout)).toContain(
          'no clean clip z.mp4'
        );
      }
      expect(failed).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('check-clip-digests.sh (R13 part E a)', () => {
  const CHECK = path.join(ROOT, 'tools/device/check-clip-digests.sh');
  const sha = (s: string) =>
    execFileSync('sha256sum', [], { input: s, encoding: 'utf8' }).split(
      ' '
    )[0]!;

  function run(
    files: Record<string, string>,
    table: string,
    plan: string[],
    extraEnv: Record<string, string> = {}
  ) {
    const dir = mkdtempSync(path.join(tmpdir(), 'gfe-digests-'));
    try {
      execFileSync('mkdir', ['-p', path.join(dir, 'clips')]);
      for (const [f, body] of Object.entries(files))
        writeFileSync(path.join(dir, 'clips', f), body);
      writeFileSync(path.join(dir, 'table'), table);
      writeFileSync(
        path.join(dir, 'plan.json'),
        JSON.stringify(plan.map((file) => ({ file })))
      );
      try {
        const out = execFileSync(
          'bash',
          [CHECK, path.join(dir, 'plan.json'), path.join(dir, 'clips')],
          {
            encoding: 'utf8',
            env: {
              ...process.env,
              GFE_CLIP_DIGESTS: path.join(dir, 'table'),
              ...extraEnv,
            },
            stdio: 'pipe',
          }
        );
        return { code: 0, out };
      } catch (e) {
        const x = e as { status?: number; stdout?: string };
        return { code: x.status ?? -1, out: String(x.stdout) };
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('passes when every clip matches the table', () => {
    const r = run(
      { 'a.mp4': 'aaa', 'a.dark.mp4': 'bbb' },
      `${sha('aaa')}  a.mp4\n${sha('bbb')}  a.dark.mp4\n`,
      ['a.mp4', 'a.dark.mp4', 'a.mp4']
    );
    expect(r).toEqual({
      code: 0,
      out: 'clip digests: 2 of 2 match tools/device/clips.sha256\n',
    });
  });

  it('accepts any listed line of a clip and skips comments (R14)', () => {
    const table =
      `# comment  a.dark.mp4\n${sha('aaa')}  a.mp4\n` +
      `${sha('bbb')}  a.dark.mp4\n${sha('ccc')}  a.dark.mp4\n`;
    expect(
      run({ 'a.mp4': 'aaa', 'a.dark.mp4': 'ccc' }, table, [
        'a.mp4',
        'a.dark.mp4',
      ]).code
    ).toBe(0);
    const r = run({ 'a.mp4': 'aaa', 'a.dark.mp4': 'ddd' }, table, [
      'a.mp4',
      'a.dark.mp4',
    ]);
    expect(r.code).toBe(1);
    expect(r.out).toContain(
      `digest differs: a.dark.mp4 table ${sha('bbb')} ${sha('ccc')}, cut ${sha('ddd')}`
    );
  });

  it('fails on one changed byte, a clip the table lacks, or a missing clip', () => {
    const r = run(
      { 'a.mp4': 'aab', 'b.mp4': 'ccc' },
      `${sha('aaa')}  a.mp4\n${sha('ddd')}  c.mp4\n`,
      ['a.mp4', 'b.mp4', 'c.mp4']
    );
    expect(r.code).toBe(1);
    expect(r.out).toContain(
      `digest differs: a.mp4 table ${sha('aaa')}, cut ${sha('aab')}`
    );
    expect(r.out).toContain(`not in the table: ${sha('ccc')}  b.mp4`);
    expect(r.out).toContain('missing clip c.mp4');
    expect(r.out).toContain('clip digests: 3 of 3 differ');
  });

  it('candidate mode (R15, ADR-0023) reports every clip and does not fail', () => {
    const r = run(
      { 'a.mp4': 'aab', 'b.mp4': 'ccc' },
      `${sha('aaa')}  a.mp4\n`,
      ['a.mp4', 'b.mp4'],
      { CLIP_DIGESTS_CANDIDATE: '1' }
    );
    expect(r.code).toBe(0);
    expect(r.out).toContain('candidate run (not a pass): 2 of 2 differ');
    expect(r.out).toContain(`candidate: ${sha('aab')}  a.mp4`);
    expect(r.out).toContain(`candidate: ${sha('ccc')}  b.mp4`);
    expect(r.out).not.toContain('match tools/device/clips.sha256');
  });
});

describe('prepare-clips.sh encoder (R15, ADR-0023)', () => {
  it('cuts and degrades with x264 without assembly, fixed threads, ffmpeg SIMD off', () => {
    const text = readFileSync(SCRIPT, 'utf8');
    expect(text).toContain('-x264-params no-asm=1:threads=4');
    expect(text).toContain('-cpuflags 0');
    // Both encodes of the pinned path go through the same settings.
    expect(text.match(/cut_ffmpeg "\$\{CUT_GLOBAL\[@\]\}"/g)?.length).toBe(2);
    expect(text.match(/"\$\{CUT_ENCODE\[@\]\}"/g)?.length).toBe(2);
    expect(CUT_SPEC).toBe('fit640-h264-crf18-noaudio-noasm-v2');
  });
});
