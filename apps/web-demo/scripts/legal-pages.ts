/**
 * Writes public/privacy.html and public/terms.html from src/lib/legal.ts
 * (R30), and public/licenses.txt from src/lib/licences.ts (R31; the Android
 * package can reuse it). Run after any change to the legal text or the
 * licences: `yarn workspace @gfe/web-demo legal`. A unit test fails when the
 * committed files differ from this output.
 */
import { writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { legalHtml, type LegalKind } from '../src/lib/legalHtml';
import { licencesTxt } from '../src/lib/licencesTxt';

const here = path.dirname(fileURLToPath(import.meta.url));
for (const kind of ['privacy', 'terms'] as LegalKind[]) {
  const file = path.resolve(here, '../public', `${kind}.html`);
  writeFileSync(file, legalHtml(kind));
  console.log(`wrote ${path.relative(process.cwd(), file)}`);
}
const txt = path.resolve(here, '../public/licenses.txt');
writeFileSync(txt, licencesTxt());
console.log(`wrote ${path.relative(process.cwd(), txt)}`);
