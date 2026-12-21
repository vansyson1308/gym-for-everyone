/**
 * Holdout meter (R14 part C, QC-R13 "Giao kèo của máy đo holdout"): the
 * workflow .github/workflows/holdout.yml takes exactly two paths from the
 * sealed branch, merges them into this checkout (never committed), plans
 * the replays of every holdout clip and scores them (holdoutReport.ts).
 *
 *   yarn tsx tools/device/holdout.ts merge <dir with the two paths> <version>
 *   yarn tsx tools/device/holdout.ts plan <out.json>
 *
 * <version> names the sealed set (`v3`, `v4`, …, R17): its two paths are
 * tools/fixtures/manifest.holdout-<version>.yaml and holdout/<version>/labels.
 *
 * The tool prints counts only, never a label or a clip id: the workflow log
 * is readable by the builder, who must not see the sealed data.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import * as path from 'node:path';
import { isOnSetup, loadDefs, type ClipLabels } from '../fixtures/evalLib';
import { readConfig } from './replay';
import {
  clipsCacheKey,
  planClips,
  readManifest,
  type ClipInfo,
} from './replayLib';

const ROOT = path.resolve(__dirname, '../..');

/** A sealed holdout version: `v` and a number (`v3`, `v4`, …). */
export const HOLDOUT_VERSION_RE = /^v[0-9]+$/;

/** The version if it is one, else an error (no path is built from it). */
export function checkHoldoutVersion(version: string | undefined): string {
  if (version === undefined || !HOLDOUT_VERSION_RE.test(version)) {
    throw new Error('bad holdout version (expected v<number>, e.g. v4)');
  }
  return version;
}

export type HoldoutPaths = {
  /** The sealed manifest, relative to the sealed branch's root. */
  manifest: string;
  /** The sealed labels folder (`<exercise>/<id>.labels.json`). */
  labels: string;
};

/** The two paths of the contract for a sealed version (R17). */
export function holdoutPaths(version: string): HoldoutPaths {
  const v = checkHoldoutVersion(version);
  return {
    manifest: `tools/fixtures/manifest.holdout-${v}.yaml`,
    labels: `holdout/${v}/labels`,
  };
}

/** Planned length of a clip replayed whole (shard balancing only). */
export const WHOLE_FILE_MS = 60_000;

/** Core group of "Đóng M1" (and G6: core on setup, every negative). */
const CORE = ['squat', 'pushup', 'plank'];

export type ManifestEntries = {
  /** Entry blocks to append, each starting `  - id: `. */
  blocks: string[];
  ids: string[];
  excluded: number;
};

/**
 * The entries of a holdout manifest: blocks indented by 2 and starting with
 * `- id:`; an entry with `excluded:` is skipped; every other one must say
 * `split: holdout`.
 */
export function holdoutEntries(yaml: string): ManifestEntries {
  const text = yaml.replace(/\r\n/g, '\n');
  const start = text.search(/^ {2}- id: /m);
  if (start < 0) return { blocks: [], ids: [], excluded: 0 };
  const blocks: string[] = [];
  const ids: string[] = [];
  let excluded = 0;
  for (const raw of text.slice(start).split(/\n(?= {2}- id: )/)) {
    const block = raw.replace(/\s+$/, '');
    const id = block.match(/^ {2}- id: *([^\s#]+)/)?.[1];
    if (!id) throw new Error('holdout manifest: an entry without an id');
    if (/\n {4}excluded:/.test(block)) {
      excluded++;
      continue;
    }
    if (!/\n {4}split: *holdout\b/.test(block)) {
      throw new Error(
        `holdout manifest entry ${ids.length + 1}: not split: holdout`
      );
    }
    blocks.push(block);
    ids.push(id);
  }
  return { blocks, ids, excluded };
}

/** Every `<exercise>/<id>.labels.json` under the labels folder. */
export function labelFiles(dir: string): { exercise: string; file: string }[] {
  const out: { exercise: string; file: string }[] = [];
  for (const ex of readdirSync(dir).sort()) {
    const d = path.join(dir, ex);
    if (!statSync(d).isDirectory()) continue;
    for (const f of readdirSync(d).sort()) {
      if (f.endsWith('.labels.json')) out.push({ exercise: ex, file: f });
    }
  }
  return out;
}

export type MergeCounts = {
  entries: number;
  excluded: number;
  labels: number;
  /** Labels whose clip has no usable manifest entry (not scored). */
  labelsWithoutEntry: number;
};

/**
 * Appends the holdout entries to `<root>/tools/fixtures/manifest.yaml` and
 * copies the labels to `<root>/fixtures/<exercise>/`. Refuses an id that
 * the dev data already has, so nothing of dev is overwritten.
 */
export function mergeHoldout(
  src: string,
  version: string,
  root: string = ROOT
): MergeCounts {
  const paths = holdoutPaths(version);
  const manifestFile = path.join(root, 'tools/fixtures/manifest.yaml');
  const manifest = readFileSync(manifestFile, 'utf8');
  const known = readManifest(manifest);
  const entries = holdoutEntries(
    readFileSync(path.join(src, paths.manifest), 'utf8')
  );
  for (const id of entries.ids) {
    if (known.has(id)) throw new Error('holdout id already in the manifest');
  }
  if (new Set(entries.ids).size !== entries.ids.length) {
    throw new Error('holdout manifest: duplicate ids');
  }
  const files = labelFiles(path.join(src, paths.labels));
  let labelsWithoutEntry = 0;
  const ids = new Set(entries.ids);
  for (const { exercise, file } of files) {
    const labels = JSON.parse(
      readFileSync(path.join(src, paths.labels, exercise, file), 'utf8')
    ) as ClipLabels;
    if (`${labels.id}.labels.json` !== file) {
      throw new Error('holdout labels: file name and id differ');
    }
    if (labels.split !== 'holdout') {
      throw new Error('holdout labels: split is not holdout');
    }
    const out = path.join(root, 'fixtures', exercise, file);
    if (existsSync(out)) throw new Error('holdout labels: file already exists');
    if (!ids.has(labels.id) && !labels.excluded) labelsWithoutEntry++;
    mkdirSync(path.dirname(out), { recursive: true });
    copyFileSync(path.join(src, paths.labels, exercise, file), out);
  }
  const sep = manifest.endsWith('\n') ? '\n' : '\n\n';
  writeFileSync(
    manifestFile,
    manifest + sep + entries.blocks.map((b) => b + '\n').join('\n')
  );
  return {
    entries: entries.ids.length,
    excluded: entries.excluded,
    labels: files.length,
    labelsWithoutEntry,
  };
}

/** Labels of a split, read without landmarks (holdout clips have none). */
export function readLabels(
  dir: string,
  split: string
): { exercise: string; labels: ClipLabels }[] {
  const out: { exercise: string; labels: ClipLabels }[] = [];
  for (const ex of readdirSync(dir).sort()) {
    const d = path.join(dir, ex);
    if (!statSync(d).isDirectory() || ex === '__tests__') continue;
    for (const f of readdirSync(d).sort()) {
      if (!f.endsWith('.labels.json')) continue;
      const labels = JSON.parse(
        readFileSync(path.join(d, f), 'utf8')
      ) as ClipLabels;
      if (labels.split === split && !labels.excluded)
        out.push({ exercise: ex, labels });
    }
  }
  return out;
}

/**
 * What the planner needs, from labels and manifest only: the scored length
 * is the label window, else the manifest trim. `g6` as in replay.ts
 * clipInfos: the core group on its setup, and every negative clip.
 */
export function labelClipInfos(
  labels: readonly { labels: ClipLabels }[],
  manifestYaml: string,
  defs: ReadonlyMap<string, import('@gfe/core').ExerciseDef>
): ClipInfo[] {
  const manifest = readManifest(manifestYaml);
  return labels
    .filter(({ labels: l }) => manifest.has(l.id))
    .map(({ labels: l }) => {
      const m = manifest.get(l.id)!;
      // Only balances the shards: a whole-file clip (no window, no trim)
      // counts as WHOLE_FILE_MS, so every job computes the same plan.
      const durationMs = l.window
        ? l.window.toMs - l.window.fromMs
        : m.trim
          ? (m.trim[1] - m.trim[0]) * 1000
          : WHOLE_FILE_MS;
      if (!(durationMs > 0)) throw new Error('a holdout clip has no length');
      return {
        id: l.id,
        window: l.window,
        durationMs,
        exercises: l.evaluate.map((e) => e.exercise),
        g6: l.evaluate.some((e) => {
          if (e.kind === 'negative') return true;
          const def = defs.get(e.exercise);
          return (
            def !== undefined &&
            CORE.includes(e.exercise) &&
            isOnSetup(def, m.view)
          );
        }),
      };
    });
}

/**
 * The holdout plan: every holdout clip on the app's detectors (`runs`
 * times each, replay.sh), no frame-skip levels (f_min comes from seeded
 * sparse sampling of the landmarks, holdoutReport.ts), and the degraded
 * profiles of replay-clips.json (report only).
 */
export function holdoutPlan(root: string = ROOT) {
  const cfg = readConfig();
  const manifest = readFileSync(
    path.join(root, 'tools/fixtures/manifest.yaml'),
    'utf8'
  );
  const infos = labelClipInfos(
    readLabels(path.join(root, 'fixtures'), 'holdout'),
    manifest,
    loadDefs(path.join(root, 'content/exercises'))
  );
  if (infos.length === 0) throw new Error('no holdout clip to replay');
  return planClips(
    manifest,
    infos,
    cfg.shards,
    cfg.detectors,
    [],
    cfg.degradeProfiles
  );
}

function main() {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'merge' && a && b) {
    const c = mergeHoldout(a, b);
    process.stdout.write(
      `holdout ${b} merged: ${c.entries} manifest entries (${c.excluded} excluded skipped), ${c.labels} label files, ${c.labelsWithoutEntry} labels without an entry\n`
    );
    return;
  }
  if (cmd === 'plan' && a) {
    const plan = holdoutPlan();
    writeFileSync(a, JSON.stringify(plan, null, 2));
    const clips = new Set(plan.map((p) => p.clipId)).size;
    process.stdout.write(
      `holdout plan: ${plan.length} runs of ${clips} clips\n${clipsCacheKey(plan)}\n`
    );
    return;
  }
  if (cmd === 'copy-labels' && a) {
    // The holdout labels next to a generation's landmarks (report job only).
    let n = 0;
    for (const { exercise, labels } of readLabels(
      path.join(ROOT, 'fixtures'),
      'holdout'
    )) {
      const out = path.join(a, exercise, `${labels.id}.labels.json`);
      mkdirSync(path.dirname(out), { recursive: true });
      copyFileSync(
        path.join(ROOT, 'fixtures', exercise, `${labels.id}.labels.json`),
        out
      );
      n++;
    }
    process.stdout.write(`holdout labels copied: ${n}\n`);
    return;
  }
  console.error(
    'usage: holdout.ts merge <dir> <version> | plan <out.json> | copy-labels <dir>'
  );
  process.exit(2);
}

if (require.main === module) main();
