/**
 * R31: the licence notices a paid release needs. Every runtime dependency
 * of the web app, and everything else that ships in its bundle (upstream
 * exercise configs, MediaPipe model, voice clips, preview data), is listed
 * on the Licences page and in public/licenses.txt, with the full texts.
 */
import { describe, expect, it } from '@jest/globals';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  APP_LICENCE,
  CC_BY_4_LEGALCODE,
  COMPONENTS,
  DOD_DISCLAIMER,
  isDvids,
  LICENCE_ORDER,
  VIENEU_NOTICE,
  VOICE_NAME,
} from '../lib/licences';
import { licencesTxt } from '../lib/licencesTxt';
import { APACHE_2_TEXT, MIT_TEXT } from '../lib/licenceTexts';
import { MODEL_URL } from '../lib/model';

const APP = path.resolve(__dirname, '../..');
const ROOT = path.resolve(APP, '../..');
const PUBLIC = path.join(APP, 'public');
type Pkg = {
  name: string;
  version?: string;
  license?: string;
  dependencies?: Record<string, string>;
};
const readJson = <T>(file: string): T =>
  JSON.parse(readFileSync(file, 'utf8')) as T;
const appPkg = readJson<Pkg>(path.join(APP, 'package.json'));
const runtime = Object.entries(appPkg.dependencies ?? {});
const txt = readFileSync(path.join(PUBLIC, 'licenses.txt'), 'utf8');
const count = (hay: string, needle: string) => hay.split(needle).length - 1;

describe('licences (R31)', () => {
  it('public/licenses.txt is exactly what the app says (yarn legal)', () => {
    expect(txt).toBe(licencesTxt());
  });

  it('every runtime dependency is on the page and in licenses.txt', () => {
    expect(runtime.length).toBeGreaterThan(0);
    for (const [name, range] of runtime) {
      // Pinned: the version on the page is the version in the bundle.
      expect(range).toMatch(/^\d+\.\d+\.\d+$/);
      const c = COMPONENTS.find((x) => x.npm === name);
      expect(c).toBeDefined();
      expect(c!.version).toBe(range);
      expect(txt).toContain(`npm: ${name}@${range}`);
    }
  });

  it('the workspace packages the app imports bring no dependencies', () => {
    const used = new Set<string>();
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory() && e.name !== '__tests__') walk(p);
        else if (/\.tsx?$/.test(e.name))
          for (const m of readFileSync(p, 'utf8').matchAll(
            /from '(@gfe\/[a-z-]+)'/g
          ))
            used.add(m[1]!);
      }
    };
    walk(path.join(APP, 'src'));
    expect(used.size).toBeGreaterThan(0);
    for (const name of used) {
      const pkg = readJson<Pkg>(
        path.join(ROOT, 'packages', name.slice('@gfe/'.length), 'package.json')
      );
      expect(pkg.license).toBe('MIT');
      expect(pkg.dependencies ?? {}).toEqual({});
    }
  });

  it('installed packages match the list, with their own dependencies', () => {
    // Runs where the packages are installed (CI, after `yarn install`).
    const dirs = [
      path.join(APP, 'node_modules'),
      path.join(ROOT, 'node_modules'),
    ];
    const find = (name: string) =>
      dirs
        .map((d) => path.join(d, name))
        .find((d) => existsSync(path.join(d, 'package.json')));
    if (!find(runtime[0]![0])) return;
    const seen = new Set<string>();
    const visit = (name: string) => {
      if (seen.has(name)) return;
      seen.add(name);
      const dir = find(name);
      expect(dir).toBeDefined();
      const pkg = readJson<Pkg>(path.join(dir!, 'package.json'));
      const c = COMPONENTS.find((x) => x.npm === name);
      expect(c).toBeDefined();
      expect(c!.version).toBe(pkg.version);
      expect(c!.licence).toBe(pkg.license);
      // A NOTICE file in the package would have to be passed on.
      const notice = readdirSync(dir!).find((f) => /^notice/i.test(f));
      if (notice)
        expect(c!.notice?.trim()).toBe(
          readFileSync(path.join(dir!, notice), 'utf8').trim()
        );
      for (const dep of Object.keys(pkg.dependencies ?? {})) visit(dep);
    };
    for (const [name] of runtime) visit(name);
  });

  it('each licence text is there once, with the notices', () => {
    expect(count(txt, MIT_TEXT.trim())).toBe(1);
    expect(count(txt, APACHE_2_TEXT.trim())).toBe(1);
    expect(count(txt, 'TERMS AND CONDITIONS FOR USE, REPRODUCTION')).toBe(1);
    expect(txt).toContain('END OF TERMS AND CONDITIONS');
    expect(txt).toContain(CC_BY_4_LEGALCODE);
    expect(txt).toContain(VIENEU_NOTICE);
    expect(txt).toContain(DOD_DISCLAIMER);
    for (const line of APP_LICENCE.copyright) expect(txt).toContain(line);
    // Every licence a component names has its section.
    for (const c of COMPONENTS) expect(LICENCE_ORDER).toContain(c.licence);
    for (const id of LICENCE_ORDER)
      expect(COMPONENTS.some((c) => c.licence === id)).toBe(true);
  });

  it('the upstream copyright line ships, as in the repository LICENSE', () => {
    const license = readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
    const upstream = COMPONENTS.find((c) => c.id === 'upstream')!;
    expect(license).toContain(upstream.copyright);
    expect(upstream.licence).toBe('MIT');
    expect(txt).toContain(upstream.copyright);
    // The permission text is the repository's own, word for word.
    const perm = MIT_TEXT.slice(MIT_TEXT.indexOf('Permission')).trim();
    expect(license.replace(/\s+/g, ' ')).toContain(perm.replace(/\s+/g, ' '));
  });

  it('the voice, the model and the preview data are the ones credited', () => {
    const manifest = readJson<{ voice: string }>(
      path.join(PUBLIC, 'voice/manifest.json')
    );
    expect(manifest.voice).toBe(`VieNeu-TTS v3 Turbo · ${VOICE_NAME}`);
    expect(MODEL_URL).toContain('/pose_landmarker_full/float16/1/');
    const { sets } = readJson<{ sets: { clip: string }[] }>(
      path.join(APP, 'previewSets.json')
    );
    const pages = COMPONENTS.map((c) => c.url);
    for (const { clip } of sets) {
      const file = readdirSync(path.join(ROOT, 'fixtures'))
        .map((d) => path.join(ROOT, 'fixtures', d, `${clip}.landmarks.json`))
        .find((f) => existsSync(f));
      expect(file).toBeDefined();
      const page = readJson<{ meta: { source: { licensePage: string } } }>(
        file!
      ).meta.source.licensePage;
      expect(pages).toContain(page);
      if (isDvids(page))
        expect(COMPONENTS.find((c) => c.url === page)!.licence).toBe(
          'PD-USGov'
        );
    }
  });

  it('names no person of the project, e-mail address or phone number', () => {
    expect(txt).not.toMatch(/[\w.+-]+@[a-z][\w-]*\.[a-z]{2,}/i);
    expect(txt).not.toMatch(/\+84|\b0\d{9}\b|mailto:|tel:/);
  });
});
