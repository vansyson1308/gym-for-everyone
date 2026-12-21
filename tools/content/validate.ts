/** `yarn validate:content` — see validateContent.ts. */
import {
  catalogUpstreamIds,
  checkStartSafety,
  loadContent,
  loadStartSafety,
  sourceReport,
  validateContent,
} from './validateContent';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { checkSessionContent, type SessionContent } from '@gfe/session';
import type { ExerciseDef } from '@gfe/core';

const content = loadContent();
const report = validateContent(content, {
  expectedV1: catalogUpstreamIds(),
});
// R17: pre-start safety lines (golden rule 6).
report.errors.push(
  ...checkStartSafety(
    loadStartSafety(),
    content.exercises.map((e) => e.data as ExerciseDef)
  )
);
const { total, v1, beta, hidden, rules } = report.counts;
console.log(
  `exercises: ${total} (v1 ${v1}, beta ${beta}, hidden ${hidden}), form rules: ${rules}`
);
// R09: what each exercise can measure on each pose source.
const lines = sourceReport(report.sources);
console.log(
  `\nTheo nguồn landmark (${lines.length} bài × nguồn không chạy nguyên bản; còn lại đo được đủ):`
);
for (const l of lines) console.log(`  ${l}`);
console.log('');
// R12: text lines of the set session (packages/session, MS-5).
const sessionLines = JSON.parse(
  readFileSync(
    path.resolve(__dirname, '../../content/coach/session/lines.json'),
    'utf8'
  )
) as SessionContent;
const lineErrors = checkSessionContent(sessionLines);
console.log(`session lines: ${sessionLines.lines.length}`);
report.errors.push(...lineErrors.map((e) => `content/coach/session: ${e}`));
if (report.errors.length > 0) {
  for (const e of report.errors) console.error(`✗ ${e}`);
  console.error(`${report.errors.length} problem(s)`);
  process.exit(1);
}
console.log('✓ content is valid');
