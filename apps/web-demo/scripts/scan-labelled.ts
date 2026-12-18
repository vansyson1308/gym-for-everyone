/**
 * `yarn workspace @gfe/web-demo scan-labelled` (R14-web, MS-15 d): which dev
 * clips can be a main preview set. A main set must show only corrections
 * whose truth is known:
 *
 * - filmed from the exercise's own view (`camera.view` or `altViews`, the
 *   manifest's `view` of the clip);
 * - labels with `faultsComplete: true` (every fault in the clip is named);
 * - the engine counts the labelled reps exactly;
 * - "fault" set: at least one labelled fault of grade `clear`, every rule
 *   the engine raises is a labelled fault (no correction of unknown truth);
 * - "clean" set: no labelled fault and no correction raised.
 *
 * Prints a markdown table (in docs/rounds/R14-web.md) and the candidates.
 * Uses `yaml`-free parsing of the manifest (tools/device/replayLib.ts).
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { readManifest } from '../../../tools/device/replayLib';
import {
  devClips,
  loadDef,
  readLandmarks,
  ROOT,
  simulate,
  windowed,
} from './previewLib';

type Fault = { ruleId: string; grade?: string };
type Ev = {
  exercise: string;
  kind?: string;
  reps?: number;
  holdMs?: number;
  faults?: Fault[];
  faultsComplete?: boolean;
};

export type LabelledRow = {
  id: string;
  exercise: string;
  view: string | null;
  inView: boolean;
  labelledReps: number | null;
  confirmed: number;
  faults: Fault[];
  faultsComplete: boolean;
  raised: string[];
  goodForm: string;
  verdict: 'fault' | 'clean' | '—';
  why: string;
};

export function scanLabelled(): LabelledRow[] {
  const manifest = readManifest(
    readFileSync(path.join(ROOT, 'tools/fixtures/manifest.yaml'), 'utf8')
  );
  const rows: LabelledRow[] = [];
  for (const clip of devClips()) {
    const def = loadDef(clip.exercise);
    const labels = JSON.parse(readFileSync(clip.labelsFile, 'utf8')) as {
      evaluate?: Ev[];
    };
    const ev = labels.evaluate?.find((e) => e.exercise === clip.exercise);
    if (!ev) continue;
    const view = manifest.get(clip.id)?.view ?? null;
    const views = [def.camera.view, ...(def.camera.altViews ?? [])];
    const inView = view !== null && (views as string[]).includes(view);
    const frames = windowed(
      readLandmarks(clip.landmarksFile).frames,
      clip.window
    );
    const { states, final } = simulate(def, frames, ev.reps ?? null);
    // Form and safety corrections name a rule; depth (rom) and speed
    // (tempo) corrections are measurements, listed by kind.
    const raised = new Set<string>();
    for (const s of states) {
      const c = s.correction;
      if (!c) continue;
      if (c.kind === 'form' || c.kind === 'safety')
        raised.add(c.ruleId ?? c.kind);
      else raised.add(c.kind);
    }
    const faults = ev.faults ?? [];
    const labelled = new Set(faults.map((f) => f.ruleId));
    const clear = faults.filter((f) => f.grade === 'clear');
    const repsOk =
      def.mode === 'hold' ? true : ev.reps === final.reps.confirmed;
    const unknown = [...raised].filter(
      (r) => !labelled.has(r) && r !== 'rom' && r !== 'tempo'
    );
    let verdict: LabelledRow['verdict'] = '—';
    let why = '';
    if (!inView) why = `view ${view ?? '?'} not in ${views.join('/')}`;
    else if (!ev.faultsComplete) why = 'faults not complete';
    else if (!repsOk) why = `reps ${final.reps.confirmed} ≠ ${ev.reps}`;
    else if (unknown.length) why = `raises unlabelled ${unknown.join(', ')}`;
    else if (clear.some((f) => raised.has(f.ruleId))) verdict = 'fault';
    else if (
      !faults.length &&
      !raised.size &&
      final.summary?.goodFormReps === final.reps.confirmed
    )
      verdict = 'clean';
    else if (faults.length && !clear.length) why = 'no clear fault';
    else why = 'labelled fault not raised';
    const s = final.summary;
    rows.push({
      id: clip.id,
      exercise: clip.exercise,
      view,
      inView,
      labelledReps: ev.reps ?? null,
      confirmed: final.reps.confirmed,
      faults,
      faultsComplete: ev.faultsComplete === true,
      raised: [...raised],
      goodForm: s ? `${s.goodFormReps}/${s.confirmedReps}` : '—',
      verdict,
      why,
    });
  }
  return rows;
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]).endsWith('scan-labelled.ts');
if (isMain) {
  const rows = scanLabelled();
  const out = [
    '| clip | view | reps label/engine | labelled faults | engine raised | good form | main set? |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map(
      (r) =>
        `| ${r.id} | ${r.view ?? '?'}${r.inView ? '' : ' (lệch)'} | ${r.labelledReps ?? '—'}/${r.confirmed} | ` +
        `${r.faults.map((f) => `${f.ruleId} (${f.grade ?? '?'})`).join(', ') || (r.faultsComplete ? 'none' : '—')} | ` +
        `${r.raised.join(', ') || 'none'} | ${r.goodForm} | ${r.verdict !== '—' ? `**${r.verdict}**` : r.why} |`
    ),
  ];
  console.log(out.join('\n'));
}
