import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

const DEVICE = path.resolve(__dirname, '..');
const GITHUB = path.resolve(DEVICE, '../../.github');

/**
 * Behaves per --install as the words of $PLAN say: `ok`, `eof` (the connection
 * broke: half a file stays, exit 1, as in run 51419761477) or `empty` (it says
 * that all went well, and nothing is there).
 */
const FAKE_SDKMANAGER = `#!/usr/bin/env bash
if [ "$1" = --licenses ]; then read -r a; echo licenses >> "$ANDROID_HOME/calls"; exit 0; fi
echo "$*" >> "$ANDROID_HOME/calls"
n=$(grep -c install "$ANDROID_HOME/calls")
set -- $PLAN; what=\${!n}
[ -e "$ANDROID_HOME/.downloadIntermediates" ] && echo dirty >> "$ANDROID_HOME/dirty"
mkdir -p "$ANDROID_HOME/.downloadIntermediates"
if [ "$what" = eof ]; then echo "Premature EOF" >&2; exit 1; fi
[ "$what" = empty ] && exit 0
d="$ANDROID_HOME/system-images/android-34/google_apis/x86_64"
mkdir -p "$d"; echo image > "$d/system.img"
`;

describe('downloads of the CI jobs (R23)', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'gfe-sdk-'));
    const bin = path.join(dir, 'cmdline-tools/latest/bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(path.join(bin, 'sdkmanager'), FAKE_SDKMANAGER);
    chmodSync(path.join(bin, 'sdkmanager'), 0o755);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const sh = (cmd: string, args: string[], env: Record<string, string>) =>
    spawnSync(path.join(DEVICE, cmd), args, {
      encoding: 'utf8',
      env: { ...process.env, RETRY_WAITS: '0 0 0', ...env },
    });
  const sdk = (plan: string) => {
    const r = sh('sdk-packages.sh', ['34'], { ANDROID_HOME: dir, PLAN: plan });
    const calls = readFileSync(path.join(dir, 'calls'), 'utf8').split('\n');
    return {
      rc: r.status,
      out: r.stdout,
      installs: calls.filter((c) => c.startsWith('--install')),
    };
  };

  it('the Android image comes at once when the network is fine', () => {
    const r = sdk('ok');
    expect(r.rc).toBe(0);
    expect(r.installs).toEqual([
      '--install emulator platform-tools platforms;android-34 system-images;android-34;google_apis;x86_64 --channel=0',
    ]);
    expect(r.out).not.toContain('::');
  });

  it('a broken connection is tried again, without the half file', () => {
    const r = sdk('eof eof ok');
    expect(r.rc).toBe(0);
    expect(r.installs).toHaveLength(3);
    expect(existsSync(path.join(dir, 'dirty'))).toBe(false);
    // Not in silence: each one is in the job log.
    expect(r.out.match(/::warning/g)).toHaveLength(2);
    expect(r.out).toContain(
      'system-images;android-34;google_apis;x86_64: hỏng'
    );
  });

  it('gives up after the fourth, and does not take an empty folder', () => {
    const r = sdk('eof eof eof eof ok');
    expect(r.rc).toBe(1);
    expect(r.installs).toHaveLength(4);
    expect(r.out).toContain('::error title=Không tải được::');
    rmSync(path.join(dir, 'calls'));
    expect(sdk('empty').rc).not.toBe(0);
  });

  it('keeps the exit code of the command', () => {
    expect(sh('retry.sh', ['sh', '-c', 'exit 7'], {}).status).toBe(7);
    expect(sh('retry.sh', ['true'], {}).status).toBe(0);
  });

  it('only downloads are run again, never a test or a measurement', () => {
    const files = [
      ...readdirSync(path.join(GITHUB, 'workflows')).map(
        (f) => `workflows/${f}`
      ),
      ...readdirSync(path.join(GITHUB, 'actions')).map(
        (f) => `actions/${f}/action.yml`
      ),
    ];
    const uses = files.flatMap((f) =>
      [
        ...readFileSync(path.join(GITHUB, f), 'utf8').matchAll(
          /retry\.sh (.*)/g
        ),
      ].map((m) => m[1]!)
    );
    expect(uses.sort()).toEqual([
      "bash -c '",
      'bundle exec pod install --project-directory=ios',
      'bundle install',
      "sh -c 'sudo apt-get update && sudo apt-get install -y ffmpeg bc jq'",
      "sh -c 'sudo apt-get update && sudo apt-get install -y ffmpeg'",
      "sh -c 'sudo apt-get update && sudo apt-get install -y ffmpeg'",
      'xcodebuild -downloadComponent MetalToolchain',
      'yarn install --immutable',
      'yarn workspace @gfe/web-demo playwright install --with-deps chromium',
      'yarn workspace @gfe/web-demo playwright install --with-deps chromium',
      'yarn workspace @gfe/web-demo playwright install --with-deps chromium webkit firefox',
      'yarn workspace @gfe/web-demo playwright install --with-deps webkit',
    ]);
    const device = readFileSync(
      path.join(GITHUB, 'workflows/device.yml'),
      'utf8'
    );
    expect(device).toMatch(
      /retry\.sh bash -c '\n +set -o pipefail\n +curl -fsSL "https:\/\/get\.maestro\.mobile\.dev" \| bash && test -x "[^"]*maestro"'\n/
    );
  });

  it('the flake guard still runs 30 times on both, without a second try', () => {
    const ci = readFileSync(path.join(GITHUB, 'workflows/ci.yml'), 'utf8');
    const guard = ci.slice(ci.indexOf('  web-demo-flake-guard:'));
    const step = guard.slice(0, guard.indexOf('- name: Summary'));
    expect(step).toContain('--project webkit-desktop --project webkit-phone');
    expect(step).toContain('-g "guided session" --repeat-each=30 --retries=0');
    expect(step).toContain('set -o pipefail');
    expect(ci.match(/flake-guard\.json/g)).toHaveLength(1);
  });

  it('every emulator job gets the image before the emulator action asks', () => {
    const avd = readFileSync(
      path.join(GITHUB, 'actions/avd/action.yml'),
      'utf8'
    );
    const own = avd.indexOf('tools/device/sdk-packages.sh');
    expect(own).toBeGreaterThan(0);
    expect(own).toBeLessThan(avd.indexOf('uses: reactivecircus/'));
    const device = readFileSync(
      path.join(GITHUB, 'workflows/device.yml'),
      'utf8'
    );
    const jobs = device.split(/\n(?= {2}[a-z][a-z0-9-]*:\n)/);
    const emulator = jobs.filter((j) => j.includes('uses: reactivecircus/'));
    expect(emulator).toHaveLength(4);
    for (const j of emulator)
      expect(j.indexOf('uses: ./.github/actions/avd')).toBeLessThan(
        j.indexOf('uses: reactivecircus/')
      );
  });
});
