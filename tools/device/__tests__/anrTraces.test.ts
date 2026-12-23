import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

const DEVICE = path.resolve(__dirname, '..');

/**
 * An adb whose device keeps /data/anr like Android does: only root can read
 * it. `root` works unless ROOT_ALLOWED=0 (a Google Play image, a phone).
 */
const FAKE_ADB = `#!/usr/bin/env bash
cd "$FAKE" || exit 9
rooted() { [ -e rooted ]; }
case "$*" in
  root) [ "$ROOT_ALLOWED" = 1 ] && touch rooted; exit 0 ;;
  wait-for-device) exit 0 ;;
  "shell id -u") rooted && echo 0 || echo 2000 ;;
  "shell ls /data/anr") ls anr ;;
  "shell find /data/anr -type f -newer /data/local/tmp/gfe-run-start")
    find anr -type f -newer start ;;
  "pull /data/anr "*)
    rooted || { echo "failed to copy: Permission denied"; exit 1; }
    cp -r anr "$3" ;;
  *) echo "unexpected: adb $*" >&2; exit 9 ;;
esac
`;

describe('anr-traces.sh (QC-R22 4.4)', () => {
  let dir: string;
  let out: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'gfe-anr-'));
    out = path.join(dir, 'out');
    mkdirSync(out);
    mkdirSync(path.join(dir, 'anr'));
    writeFileSync(path.join(dir, 'start'), '');
    const boot = new Date(Date.now() - 60_000);
    utimesSync(path.join(dir, 'start'), boot, boot);
    mkdirSync(path.join(dir, 'bin'));
    writeFileSync(path.join(dir, 'bin/adb'), FAKE_ADB);
    chmodSync(path.join(dir, 'bin/adb'), 0o755);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const run = (rootAllowed = true) =>
    execFileSync('bash', [path.join(DEVICE, 'anr-traces.sh'), out], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${path.join(dir, 'bin')}:${process.env.PATH}`,
        FAKE: dir,
        ROOT_ALLOWED: rootAllowed ? '1' : '0',
        ADB_RETRY_S: '0',
      },
    });

  it('saves every trace of the device, which only root can read', () => {
    writeFileSync(path.join(dir, 'anr/anr_1'), '"main" prio=5 Blocked');
    writeFileSync(path.join(dir, 'anr/anr_2'), '"main" prio=5 Native');
    expect(run()).toBe(
      'ANR traces: 2 from this run, 0 from before it, 2 saved (adb is root)\n'
    );
    expect(readFileSync(path.join(out, 'anr/anr_1'), 'utf8')).toMatch(
      /Blocked/
    );
    expect(existsSync(path.join(out, 'anr/anr_2'))).toBe(true);
  });

  it('says in the log that it could read them when there was no ANR', () => {
    expect(run()).toBe(
      'ANR traces: 0 from this run, 0 from before it, 0 saved (adb is root)\n'
    );
  });

  it('tells one of the start of the emulator from one of the run', () => {
    const old = path.join(dir, 'anr/anr_0');
    writeFileSync(old, 'com.google.android.apps.nexuslauncher');
    const before = new Date(Date.now() - 120_000);
    utimesSync(old, before, before);
    expect(run()).toBe(
      'ANR traces: 0 from this run, 1 from before it, 1 saved (adb is root)\n'
    );
    writeFileSync(path.join(dir, 'anr/anr_1'), 'com.gymforeveryone.app');
    rmSync(path.join(out, 'anr'), { recursive: true });
    expect(run()).toMatch(/^ANR traces: 1 from this run, 1 from before it, 2 /);
  });

  it('says so, and does not fail the job, when adb cannot be root', () => {
    writeFileSync(path.join(dir, 'anr/anr_1'), 'x');
    expect(run(false)).toBe(
      'ANR traces: NOT saved, adb is not root (uid 2000)\n'
    );
    expect(existsSync(path.join(out, 'anr'))).toBe(false);
  });

  it('is run by device-smoke after its other adb readings, in every run', () => {
    const smoke = readFileSync(path.join(DEVICE, 'smoke.sh'), 'utf8');
    const at = smoke.indexOf('\nbash "$HERE/anr-traces.sh" "$OUT"\n');
    expect(at).toBeGreaterThan(smoke.indexOf('kill "$LOGCAT_PID"'));
    expect(at).toBeGreaterThan(smoke.indexOf('dumpsys activity anr'));
    // The mark that separates the two comes before the app is opened.
    const mark = smoke.indexOf('touch /data/local/tmp/gfe-run-start');
    expect(mark).toBeGreaterThan(0);
    expect(mark).toBeLessThan(smoke.indexOf('maestro_flow open-camera-demo'));
  });
});
