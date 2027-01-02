/**
 * Build checks of the Android app (R33, docs/adr/0037-android-package.md),
 * run by .github/workflows/android-shell.yml:
 *
 *   yarn tsx tools/device/shell-check.ts permissions <aapt2 dump permissions output>
 *   yarn tsx tools/device/shell-check.ts deps <gradle :app:dependencies output>
 *
 * permissions: the APK asks for nothing beyond ALLOWED_PERMISSIONS.
 * deps: every module of the release runtime classpath has its licence on
 * the app's licences list. Prints a Markdown table; exits 1 on a finding.
 */
import { readFileSync } from 'node:fs';
import {
  ALLOWED_PERMISSIONS,
  apkPermissions,
  gradleModules,
  LICENSED_DEPENDENCIES,
  unlicensedModules,
} from './shellLib';

const [what, file] = process.argv.slice(2);
if (!file || (what !== 'permissions' && what !== 'deps')) {
  console.error('usage: shell-check.ts permissions|deps <file>');
  process.exit(2);
}
const text = readFileSync(file, 'utf8');
let bad: string[];
if (what === 'permissions') {
  const all = apkPermissions(text);
  bad = all.filter((p) => !ALLOWED_PERMISSIONS.includes(p));
  console.log('### APK permissions\n');
  for (const p of all)
    console.log(`- ${p}${bad.includes(p) ? ' **(not allowed)**' : ''}`);
  if (!all.includes('android.permission.CAMERA')) bad.push('CAMERA missing');
} else {
  const mods = gradleModules(text);
  bad = unlicensedModules(text);
  console.log(`### Release runtime classpath: ${mods.length} modules\n`);
  console.log('| Module | Licence |\n|---|---|');
  for (const m of mods)
    console.log(
      `| ${m} | ${LICENSED_DEPENDENCIES.find((d) => d.match.test(m))?.licence ?? '**not on the licences list**'} |`
    );
  if (mods.length === 0) bad.push('no module read from the dependency tree');
}
if (bad.length) {
  console.log(`\n**${what}: ${bad.join(', ')}**`);
  process.exit(1);
}
