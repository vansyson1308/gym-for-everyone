import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { Script } from 'node:vm';
import { describe, expect, it } from '@jest/globals';
import {
  buildPrecache,
  renderServiceWorker,
  tierOf,
  type BuiltFile,
} from '../lib/precache';

const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const f = (p: string, bytes = 10): BuiltFile => ({
  path: p,
  sha256: digest(p),
  bytes,
});
const BUILD = [
  f('index.html'),
  f('voice.html'),
  f('measure.html'),
  f('sw.js'),
  f('og.png'),
  f('manifest.webmanifest'),
  f('assets/index-abc.js', 100),
  f('assets/measure-xyz.js'),
  f('data/preview/squat-clean.json', 1000),
  f('voice/num.1.mp3'),
  f('models/pose_landmarker_full.task', 9000),
  f('wasm/vision_wasm_internal.wasm', 11000),
];

describe('service worker file list', () => {
  it('puts model and wasm in the camera tier, the page in core', () => {
    expect(tierOf('models/pose_landmarker_full.task')).toBe('camera');
    expect(tierOf('wasm/vision_wasm_internal.js')).toBe('camera');
    expect(tierOf('index.html')).toBe('core');
    expect(tierOf('voice/manifest.json')).toBe('core');
    expect(tierOf('data/preview/index.json')).toBe('core');
    expect(tierOf('sw.js')).toBe('skip');
    expect(tierOf('measure.html')).toBe('skip');
    expect(tierOf('assets/measure-xyz.js')).toBe('skip');
    expect(tierOf('og.png')).toBe('skip');
  });

  it('keeps every sha256 and sums bytes per tier', () => {
    const p = buildPrecache(BUILD, digest);
    expect(Object.keys(p.core).sort()).toEqual([
      'assets/index-abc.js',
      'data/preview/squat-clean.json',
      'index.html',
      'manifest.webmanifest',
      'voice.html',
      'voice/num.1.mp3',
    ]);
    expect(p.camera['models/pose_landmarker_full.task']).toBe(
      digest('models/pose_landmarker_full.task')
    );
    expect(p.coreBytes).toBe(10 * 4 + 100 + 1000);
    expect(p.cameraBytes).toBe(20000);
  });

  it('has a version that changes with any file and not with order', () => {
    const a = buildPrecache(BUILD, digest);
    const b = buildPrecache([...BUILD].reverse(), digest);
    expect(a.version).toMatch(/^[0-9a-f]{12}$/);
    expect(b.version).toBe(a.version);
    const changed = BUILD.map((x) =>
      x.path === 'voice/num.1.mp3' ? { ...x, sha256: digest('other') } : x
    );
    expect(buildPrecache(changed, digest).version).not.toBe(a.version);
    // A skipped file does not change the version.
    const og = BUILD.map((x) =>
      x.path === 'og.png' ? { ...x, sha256: digest('other') } : x
    );
    expect(buildPrecache(og, digest).version).toBe(a.version);
  });

  it('refuses a build without index.html', () => {
    expect(() => buildPrecache([f('voice.html')], digest)).toThrow(
      /index.html/
    );
  });

  it('fills the real template once and leaves valid JavaScript', () => {
    const template = readFileSync(
      path.join(__dirname, '../../sw/sw.js'),
      'utf8'
    );
    const p = buildPrecache(BUILD, digest);
    const sw = renderServiceWorker(template, p);
    expect(sw).not.toContain('__GFE_PRECACHE__');
    expect(sw).toContain(`"version":"${p.version}"`);
    // Parses (not run: it needs a service worker global).
    expect(() => new Script(sw)).not.toThrow();
    expect(() => renderServiceWorker('no placeholder', p)).toThrow();
  });

  it('only answers GET requests inside its own scope', () => {
    const template = readFileSync(
      path.join(__dirname, '../../sw/sw.js'),
      'utf8'
    );
    expect(template).toContain("req.method !== 'GET'");
    expect(template).toContain('if (!u.href.startsWith(scope)) return null');
    // No network call other than the checked fetch of its own files and the
    // pass-through of a core request it does not hold.
    expect(template.match(/fetch\(/g)?.length).toBe(2);
  });
});
