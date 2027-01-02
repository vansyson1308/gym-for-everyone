/**
 * R33 (docs/adr/0037-android-package.md): the page the Android app ships.
 * Takes the web app built for the shell (GFE_SHELL=android, in
 * apps/web-demo/dist-android), checks it (wwwLib.ts), and writes it to
 * www/, the webDir that `cap sync` copies into the APK, with the page
 * Capacitor shows when the app's page cannot (app-error.html) and the Android components added to
 * licenses.txt.
 */
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WASM_PATH } from '../../web-demo/src/lib/model';
import { NO_SIMD, wwwProblems } from './wwwLib';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.resolve(HERE, '../web-demo/dist-android');
const WWW = path.join(HERE, 'www');

function size(dir: string): number {
  let n = 0;
  for (const e of readdirSync(dir)) {
    const p = path.join(dir, e);
    n += statSync(p).isDirectory() ? size(p) : statSync(p).size;
  }
  return n;
}

if (!existsSync(SRC))
  throw new Error(
    `${SRC} missing: run GFE_SHELL=android yarn workspace @gfe/web-demo build`
  );
const bad = wwwProblems(SRC);
if (bad.length)
  throw new Error(`built page cannot ship:\n- ${bad.join('\n- ')}`);
rmSync(WWW, { recursive: true, force: true });
cpSync(SRC, WWW, { recursive: true });
// The app needs WebView 100 or newer (capacitor.config.json), which always
// runs wasm SIMD: MediaPipe's build without it (11 MB) would never load.
for (const f of NO_SIMD) rmSync(path.join(WWW, WASM_PATH, f), { force: true });
cpSync(
  path.join(HERE, 'static/app-error.html'),
  path.join(WWW, 'app-error.html')
);
const lic = path.join(WWW, 'licenses.txt');
writeFileSync(
  lic,
  readFileSync(lic, 'utf8') +
    readFileSync(path.join(HERE, 'static/licenses-android.txt'), 'utf8')
);
console.log(`www/ ready: ${(size(WWW) / 1e6).toFixed(2)} MB`);
