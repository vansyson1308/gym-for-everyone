/**
 * `yarn workspace @gfe/web-demo scan-preview`: what each dev clip of the
 * preview exercises would show (reps, corrections, slowdown). Used once to
 * pick the shipped preview sets; the choice is in previewSets.json.
 */
import { readFileSync } from 'node:fs';
import {
  devClips,
  loadDef,
  readLandmarks,
  simulate,
  windowed,
} from './previewLib';

const rows: string[] = [
  '| clip | labelled | confirmed | provisional seen | corrections | slowdown | main correction |',
  '| --- | --- | --- | --- | --- | --- | --- |',
];
for (const clip of devClips()) {
  const def = loadDef(clip.exercise);
  const doc = readLandmarks(clip.landmarksFile);
  const frames = windowed(doc.frames, clip.window);
  const { states, final } = simulate(def, frames, null);
  const kinds = new Map<string, number>();
  let lastKey = '';
  for (const s of states) {
    const c = s.correction;
    const key = c ? `${c.kind}:${c.text}` : '';
    if (c && key !== lastKey) kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + 1);
    lastKey = key;
  }
  const prov = states.some((s) => s.reps.provisional !== null);
  const slow = states.find((s) => s.slowdown?.active);
  const labels = JSON.parse(readFileSync(clip.labelsFile, 'utf8')) as {
    evaluate?: Array<{ reps?: number; holdMs?: number }>;
  };
  const ev = labels.evaluate?.[0];
  rows.push(
    `| ${clip.id} | ${ev?.reps ?? (ev?.holdMs !== undefined ? `${ev.holdMs} ms` : '—')} | ` +
      `${def.mode === 'hold' ? `${final.hold?.heldMs ?? 0} ms` : final.reps.confirmed} | ${prov ? 'yes' : 'no'} | ` +
      `${[...kinds].map(([k, n]) => `${k}×${n}`).join(' ') || '—'} | ` +
      `${slow ? `rep ${slow.reps.confirmed}: ${slow.slowdown!.message}` : '—'} | ${final.summary?.mainCorrection ?? '—'} |`
  );
}
console.log(rows.join('\n'));
