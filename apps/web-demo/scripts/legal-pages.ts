/**
 * Writes public/privacy.html and public/terms.html from src/lib/legal.ts
 * (R30). Run after any change to the legal text:
 * `yarn workspace @gfe/web-demo legal`. A unit test fails when the committed
 * files differ from this output.
 */
import { writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { legalHtml, type LegalKind } from '../src/lib/legalHtml';

const here = path.dirname(fileURLToPath(import.meta.url));
for (const kind of ['privacy', 'terms'] as LegalKind[]) {
  const file = path.resolve(here, '../public', `${kind}.html`);
  writeFileSync(file, legalHtml(kind));
  console.log(`wrote ${path.relative(process.cwd(), file)}`);
}
