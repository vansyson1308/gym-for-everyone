/**
 * The library (repo root) and the app (example/) must build against the same
 * version of the native worklet packages (QC-R05): two copies mean the APK
 * and the library tests use different native code.
 */
import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';

const ROOT = path.resolve(__dirname, '../../..');
const pkg = (p: string) =>
  JSON.parse(readFileSync(path.join(ROOT, p), 'utf8')) as {
    devDependencies?: Record<string, string>;
    dependencies?: Record<string, string>;
  };

describe('native worklet packages', () => {
  const root = pkg('package.json').devDependencies ?? {};
  const app = pkg('example/package.json').dependencies ?? {};
  const lock = readFileSync(path.join(ROOT, 'yarn.lock'), 'utf8');

  it('pins react-native-worklets to one exact version in both', () => {
    expect(root['react-native-worklets']).toMatch(/^\d+\.\d+\.\d+$/);
    expect(app['react-native-worklets']).toBe(root['react-native-worklets']);
  });

  it('resolves to a single version in yarn.lock', () => {
    const versions = [
      ...lock.matchAll(
        /^"react-native-worklets@[^"]+":\n {2}version: ([^\n]+)$/gm
      ),
    ].map((m) => m[1]);
    expect(new Set(versions)).toEqual(new Set([root['react-native-worklets']]));
  });
});

/**
 * R23/R24: react-native-vision-camera 5.1.0 marked the call from its frame
 * thread into the JS frame callback `@FastNative`. Such a call never reaches a
 * safe point for the garbage collector, so a callback that waits for anything
 * that needs the collector freezes the whole app (the ANR of 22/12/2026).
 * Upstream dropped the mark from the three frame callbacks in 5.2.0 (#4102)
 * and from every callback in 5.2.1 (#4112, "fix ANR in Frame Output").
 */
describe('react-native-vision-camera', () => {
  const PACKAGES = [
    'react-native-vision-camera',
    'react-native-vision-camera-worklets',
    'react-native-vision-camera-resizer',
  ];
  const root = pkg('package.json').devDependencies ?? {};
  const app = pkg('example/package.json').dependencies ?? {};

  it.each(['example', '.'])(
    'has no @FastNative callback into JS in %s',
    (workspace) => {
      const dir = path.join(
        ROOT,
        workspace,
        'node_modules/react-native-vision-camera/nitrogen/generated/android/kotlin/com/margelo/nitro/camera'
      );
      const callbacks = readdirSync(dir).filter((f) => f.startsWith('Func_'));
      expect(callbacks).toContain(
        'Func_bool_std__shared_ptr_HybridFrameSpec_.kt'
      );
      const fast = callbacks.filter((f) =>
        /^\s*@(FastNative|CriticalNative)/m.test(
          readFileSync(path.join(dir, f), 'utf8')
        )
      );
      expect(fast).toEqual([]);
    }
  );

  it('and its two companions are pinned to one version, unpatched', () => {
    const versions = PACKAGES.flatMap((name) => [root[name], app[name]]);
    expect(versions[0]).toMatch(/^\d+\.\d+\.\d+$/);
    expect(new Set(versions).size).toBe(1);
  });

  it('gets the Nitro it was generated for, one copy for all', () => {
    const lock = readFileSync(path.join(ROOT, 'yarn.lock'), 'utf8');
    const nitro = [
      ...lock.matchAll(
        /^"react-native-nitro-modules@[^"]+":\n {2}version: (\d+)\.(\d+)\.(\d+)$/gm
      ),
    ].map((m) => m.slice(1).map(Number));
    expect(nitro).toHaveLength(1);
    const [major = 0, minor = 0, patch = 0] = nitro[0] ?? [];
    // peerDependencies of react-native-vision-camera 5.2.5: >=0.37.2
    expect(major * 1e6 + minor * 1e3 + patch).toBeGreaterThanOrEqual(37_002);
  });
});

/**
 * R23: the macos-26 machines come with Ruby 3.4, the Intel ones with 3.3.
 * Ruby 3.4 no longer ships base64, which CocoaPods' activesupport needs:
 * `pod install` ended in a LoadError (CI run 51431760153).
 */
describe('CocoaPods on Ruby 3.4', () => {
  it('the Gemfile names every library that Ruby 3.4 left out', () => {
    const gemfile = readFileSync(path.join(ROOT, 'example/Gemfile'), 'utf8');
    const lock = readFileSync(path.join(ROOT, 'example/Gemfile.lock'), 'utf8');
    for (const gem of ['base64', 'bigdecimal', 'mutex_m', 'nkf']) {
      expect(gemfile).toMatch(new RegExp(`^gem '${gem}'$`, 'm'));
      expect(lock).toMatch(new RegExp(`^ {4}${gem} \\(`, 'm'));
    }
  });
});
