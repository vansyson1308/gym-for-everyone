/**
 * The service worker's file list (R13 MS-13, ADR-0016), built in Node after
 * `vite build` from every file of `dist` (vite.config.ts) and pasted into
 * sw/sw.js. Pure: the caller hashes the files.
 */
export type BuiltFile = { path: string; sha256: string; bytes: number };

export type Tier = 'core' | 'camera' | 'skip';

export type Precache = {
  /** sha256 (12 hex) of the whole list: changes when any file changes. */
  version: string;
  core: Record<string, string>;
  camera: Record<string, string>;
  coreBytes: number;
  cameraBytes: number;
};

/**
 * - camera: the pose model and the MediaPipe wasm, cached on first use;
 * - skip: the worker itself, the CI measurement page and the share image
 *   (fetched by link previews, never by the page);
 * - core: everything else (page, scripts, styles, preview data, voice,
 *   icons, manifest), cached at install.
 */
export function tierOf(path: string): Tier {
  if (path.startsWith('models/') || path.startsWith('wasm/')) return 'camera';
  if (
    path === 'sw.js' ||
    path === 'og.png' ||
    path === 'measure.html' ||
    /^assets\/measure-[^/]+\.js$/.test(path)
  ) {
    return 'skip';
  }
  return 'core';
}

export function buildPrecache(
  files: BuiltFile[],
  digest: (s: string) => string
): Precache {
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : 1));
  const out: Precache = {
    version: '',
    core: {},
    camera: {},
    coreBytes: 0,
    cameraBytes: 0,
  };
  const lines: string[] = [];
  for (const f of sorted) {
    if (f.path.includes('\\')) throw new Error(`not a URL path: ${f.path}`);
    const tier = tierOf(f.path);
    if (tier === 'skip') continue;
    out[tier][f.path] = f.sha256;
    if (tier === 'core') out.coreBytes += f.bytes;
    else out.cameraBytes += f.bytes;
    lines.push(`${f.path} ${f.sha256}`);
  }
  if (!out.core['index.html']) throw new Error('index.html missing from build');
  out.version = digest(lines.join('\n')).slice(0, 12);
  return out;
}

const PLACEHOLDER = 'self.__GFE_PRECACHE__';

/** sw/sw.js with the list in place of its placeholder (exactly once). */
export function renderServiceWorker(template: string, p: Precache): string {
  const at = template.indexOf(PLACEHOLDER);
  if (at < 0 || template.indexOf(PLACEHOLDER, at + 1) >= 0) {
    throw new Error('sw template must hold the placeholder exactly once');
  }
  const list = JSON.stringify({
    version: p.version,
    core: p.core,
    camera: p.camera,
  });
  return template.slice(0, at) + list + template.slice(at + PLACEHOLDER.length);
}
