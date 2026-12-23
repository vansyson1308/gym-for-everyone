import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';

const GITHUB = path.resolve(__dirname, '../../../.github');
const read = (f: string) => readFileSync(path.join(GITHUB, f), 'utf8');
const device = read('workflows/device.yml');
const avd = read('actions/avd/action.yml');
const clips = read('actions/restore-clips/action.yml');

/** The text of one job of a workflow, by its name. */
const job = (name: string) =>
  new RegExp(`^ {2}${name}:\\n(?:(?: {3,}.*| *#.*)?\\n)+`, 'm').exec(
    device
  )?.[0] ?? '';

describe('Actions caches (R23, ADR-0036)', () => {
  it('one Gradle cache for CI and Device', () => {
    const keys = ['workflows/ci.yml', 'workflows/device.yml'].map(
      (f) => /key: (\$\{\{ runner\.os \}\}-gradle-.*)/.exec(read(f))?.[1]
    );
    expect(keys[0]).toBeDefined();
    expect(keys[1]).toBe(keys[0]);
  });

  it('one AVD for every Device job, saved before a test ran in it', () => {
    expect(device).not.toMatch(/key: avd-/);
    expect(avd.match(/key: avd-\S.*/g)).toEqual([
      'key: avd-${{ inputs.api-level }}-x86_64-google_apis-base-v2',
      'key: avd-${{ inputs.api-level }}-x86_64-google_apis-base-v2',
    ]);
    // actions/cache would save at the end of the job, with the test's leftovers.
    expect(avd).not.toMatch(/uses: actions\/cache@/);
    expect(avd).toMatch(/emulator-options: -no-snapshot -no-window/);
  });

  it('every emulator job tests with the options its snapshot was made with', () => {
    const jobs = [
      'device-smoke',
      'camera-pipeline',
      'replay-decoder',
      'device-replay-shard',
    ];
    for (const name of jobs) {
      const text = job(name);
      expect(text).toMatch(/needs: \[build-android-x86, avd\b/);
      const options = /^ {10}options: (.*)$/m.exec(text)?.[1] ?? 'none';
      const test = /^ {10}emulator-options: (.*)$/m.exec(text)?.[1] ?? '';
      for (const word of options.replace(/\$\{\{ (\S+) \}\}/g, '$1').split(' '))
        expect(test.replace(/\$\{\{ (\S+) \}\}/g, '$1').split(' ')).toContain(
          word
        );
      expect(test).toContain('-no-snapshot-save');
    }
    expect(device.match(/android-emulator-runner@/g)).toHaveLength(jobs.length);
  });

  it('a shard whose clip set is gone says so and what to do', () => {
    expect(device).not.toContain('fail-on-cache-miss');
    expect(device.match(/uses: \.\/\.github\/actions\/restore-clips/g)).toEqual(
      Array(2).fill('uses: ./.github/actions/restore-clips')
    );
    expect(clips).toContain('::error title=Bộ clip đã bị xoá::');
    expect(clips).toContain('đã bị xoá khỏi cache của GitHub, cần chạy lại');
    // No download in a shard: 16 of them would fetch one source many times.
    expect(clips).not.toMatch(/prepare-clips|curl|yarn/);
  });

  it('a Device run ends with the table of the caches', () => {
    const last = job('caches');
    expect(last).toContain('tools/device/caches.ts report');
    expect(last).toContain('GITHUB_STEP_SUMMARY');
    expect(last).toMatch(/if: \$\{\{ !cancelled\(\) \}\}/);
  });

  it('clips never become an artifact (docs/TESTING.md)', () => {
    for (const f of readdirSync(path.join(GITHUB, 'workflows'))) {
      for (const m of read(`workflows/${f}`).matchAll(
        /upload-artifact@[^\n]*\n(?: {8,}.*\n)+/g
      ))
        // `!…` lines leave files out.
        expect(m[0].replace(/^ *!.*$/gm, '')).not.toMatch(
          /replay-clips|replay-work|\.mp4/
        );
    }
  });
});

describe('replay decoder on the device (R23 mục 5)', () => {
  it('is tested on every Device run', () => {
    expect(job('build-android-x86')).toContain('assembleReleaseAndroidTest');
    expect(job('replay-decoder')).toContain('replay-decoder-test.sh');
    expect(job('replay-decoder')).not.toContain('continue-on-error');
  });
});
