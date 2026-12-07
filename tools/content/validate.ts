/** `yarn validate:content` — see validateContent.ts. */
import {
  catalogUpstreamIds,
  loadContent,
  sourceReport,
  validateContent,
} from './validateContent';

const report = validateContent(loadContent(), {
  expectedV1: catalogUpstreamIds(),
});
const { total, v1, hidden, rules } = report.counts;
console.log(
  `exercises: ${total} (v1 ${v1}, hidden ${hidden}), form rules: ${rules}`
);
// R09: what each exercise can measure on each pose source.
const lines = sourceReport(report.sources);
console.log(
  `\nTheo nguồn landmark (${lines.length} bài × nguồn không chạy nguyên bản; còn lại đo được đủ):`
);
for (const l of lines) console.log(`  ${l}`);
console.log('');
if (report.errors.length > 0) {
  for (const e of report.errors) console.error(`✗ ${e}`);
  console.error(`${report.errors.length} problem(s)`);
  process.exit(1);
}
console.log('✓ content is valid');
