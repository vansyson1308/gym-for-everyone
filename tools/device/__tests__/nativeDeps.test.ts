/**
 * The library (repo root) and the app (example/) must build against the same
 * version of the native worklet packages (QC-R05): two copies mean the APK
 * and the library tests use different native code.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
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
