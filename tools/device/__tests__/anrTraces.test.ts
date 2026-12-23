import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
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
    expect(run()).toBe('ANR traces: 2 in /data/anr, 2 saved (adb is root)\n');
    expect(readFileSync(path.join(out, 'anr/anr_1'), 'utf8')).toMatch(
      /Blocked/
    );
    expect(existsSync(path.join(out, 'anr/anr_2'))).toBe(true);
  });

  it('says in the log that it could read them when there was no ANR', () => {
    expect(run()).toBe('ANR traces: 0 in /data/anr, 0 saved (adb is root)\n');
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
  });
});
