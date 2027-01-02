/**
 * R33 (docs/adr/0037-android-package.md): what the page inside the Android
 * app must be. Used by scripts/prepare-www.ts and its unit test.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  MODEL_PATH,
  MODEL_SHA256,
  WASM_PATH,
} from '../../web-demo/src/lib/model';

const sha256 = (file: string) =>
  createHash('sha256').update(readFileSync(file)).digest('hex');

/** MediaPipe's wasm for engines without SIMD: left out of the app. */
export const NO_SIMD = [
  'vision_wasm_nosimd_internal.js',
  'vision_wasm_nosimd_internal.wasm',
];

/** Every reason the built page in `dir` cannot ship in the app (none: ok). */
export function wwwProblems(dir: string): string[] {
  const out: string[] = [];
  const has = (p: string) => existsSync(path.join(dir, p));
  if (!has('index.html')) return ['index.html missing'];
  const html = readFileSync(path.join(dir, 'index.html'), 'utf8');
  if (!html.includes('http-equiv="Content-Security-Policy"'))
    out.push('index.html has no Content-Security-Policy');
  if (/(?:src|href)="\/(?!\/)/.test(html))
    out.push('index.html has an absolute path: the build must use base ./');
  if (/(?:src|href)="(?:https?:)?\/\//.test(html))
    out.push('index.html loads something from another origin');
  if (has('sw.js')) out.push('sw.js present: build with GFE_SHELL=android');
  if (has('measure.html')) out.push('measure.html present (CI-only page)');
  if (!has(MODEL_PATH)) out.push(`${MODEL_PATH} missing`);
  else if (sha256(path.join(dir, MODEL_PATH)) !== MODEL_SHA256)
    out.push(`${MODEL_PATH} sha256 differs from src/lib/model.ts`);
  for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'])
    if (!has(`${WASM_PATH}/${f}`)) out.push(`${WASM_PATH}/${f} missing`);
  for (const p of ['voice.html', 'privacy.html', 'terms.html', 'licenses.txt'])
    if (!has(p)) out.push(`${p} missing`);
  return out;
}
