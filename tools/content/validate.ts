/** `yarn validate:content` — see validateContent.ts. */
import {
  catalogUpstreamIds,
  checkLessons,
  checkMuscles,
  checkStartSafety,
  loadContent,
  loadEvidence,
  loadLessons,
  loadMuscles,
  loadReferences,
  loadStartSafety,
  sourceReport,
  validateContent,
} from './validateContent';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  checkGuidance,
  checkSessionContent,
  type GuidanceContent,
  type SessionContent,
} from '@gfe/session';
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
// R20: which muscles each exercise uses, and the sources (MV-1).
const muscles = loadMuscles();
report.errors.push(
  ...checkMuscles(
    muscles,
    content.exercises.map((e) => e.data as ExerciseDef)
  )
);
// R21: reference movements and the evidence register.
const movements = loadReferences();
const registers = loadEvidence();
const lessons = loadLessons();
report.errors.push(
  ...checkLessons(
    movements,
    registers,
    content.exercises.map((e) => e.data as ExerciseDef),
    lessons
  )
);
const entries = Object.values(muscles.exercises).flatMap((e) => e.muscles);
const graded = (g: string) => entries.filter((m) => m.grade === g).length;
const { total, v1, beta, hidden, rules } = report.counts;
console.log(
  `exercises: ${total} (v1 ${v1}, beta ${beta}, hidden ${hidden}), form rules: ${rules}`
);
console.log(
  `muscles: ${entries.length} entries (A ${graded('A')}, B ${graded('B')}, C ${graded('C')}), sources: ${Object.keys(muscles.sources).length}`
);
const refs = registers.flatMap((r) => Object.values(r.references));
console.log(
  `lessons: ${lessons.length} (${lessons.filter((l) => l.expertReview !== 'pending').length} reviewed), ${movements.length} movement(s), ${movements.filter((m) => m.review.status === 'expert-reviewed').length} reviewed by an expert; ${registers.flatMap((r) => r.claims).length} claims, sources read ${refs.filter((r) => r.opened).length}/${refs.length}`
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
// R21: effort, discomfort and next-time texts.
const guidance = JSON.parse(
  readFileSync(
    path.resolve(__dirname, '../../content/coach/session/guidance.json'),
    'utf8'
  )
) as GuidanceContent;
report.errors.push(
  ...checkGuidance(guidance).map((e) => `content/coach/session: ${e}`)
);
if (report.errors.length > 0) {
  for (const e of report.errors) console.error(`✗ ${e}`);
  console.error(`${report.errors.length} problem(s)`);
  process.exit(1);
}
console.log('✓ content is valid');
