/**
 * R14 part A e: per-clip table of the committed mp-full landmarks before and
 * after a regeneration, scored with the committed content. A clip is right
 * when its count equals the label (positive and fault clips), when it counts
 * nothing (negatives), or when its hold time is within M1-6's 1.5 s.
 *
 *   yarn tsx tools/fixtures/beforeAfter.ts <before-fixtures> <after-fixtures>
 *
 * Each directory is a fixtures tree (like `fixtures/`). Clips whose video
 * bytes changed between the two (a second line in tools/device/clips.sha256)
 * are marked, so a change can be told apart from the colour fix.
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  evaluateAll,
  loadClips,
  loadDefs,
  M1_6,
  readManifestViews,
  type ClipResult,
} from './evalLib';

const ROOT = path.resolve(__dirname, '../..');
const DETECTOR = 'mp-full';

export function isRight(r: ClipResult): boolean {
  if (r.mode === 'hold') {
    return (
      Math.abs((r.predHoldMs ?? 0) - (r.labelHoldMs ?? 0)) <=
      M1_6.maxHoldErrorMs
    );
  }
  if (r.kind === 'negative') return r.predReps === 0;
  return r.predReps === r.labelReps;
}

/** Clip files with more than one line in a digest table (R14). */
export function changedBytes(table: string): Set<string> {
  const n = new Map<string, number>();
  for (const line of table.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const f = line.trim().split(/\s+/)[1];
    if (f) n.set(f, (n.get(f) ?? 0) + 1);
  }
  return new Set([...n].filter(([, c]) => c > 1).map(([f]) => f));
}

export type Row = {
  clipId: string;
  exercise: string;
  kind: string;
  onSetup: boolean | null;
  label: string;
  before: string;
  after: string;
  beforeRight: boolean;
  afterRight: boolean;
  bytesChanged: boolean;
};

const shown = (r: ClipResult): string =>
  r.mode === 'hold'
    ? `${((r.predHoldMs ?? 0) / 1000).toFixed(1)} s`
    : String(r.predReps);
const labelOf = (r: ClipResult): string =>
  r.mode === 'hold'
    ? `${((r.labelHoldMs ?? 0) / 1000).toFixed(1)} s`
    : r.kind === 'negative'
      ? '0'
      : String(r.labelReps);

export function beforeAfterRows(
  before: readonly ClipResult[],
  after: readonly ClipResult[],
  changed: ReadonlySet<string>
): Row[] {
  const key = (r: ClipResult) => `${r.clipId}|${r.exercise}`;
  const b = new Map(before.map((r) => [key(r), r]));
  return after
    .filter((a) => b.has(key(a)))
    .map((a) => {
      const r = b.get(key(a))!;
      return {
        clipId: a.clipId,
        exercise: a.exercise,
        kind: a.kind,
        onSetup: a.onSetup,
        label: labelOf(a),
        before: shown(r),
        after: shown(a),
        beforeRight: isRight(r),
        afterRight: isRight(a),
        bytesChanged: changed.has(`${a.clipId}.mp4`),
      };
    })
    .sort((x, y) => x.clipId.localeCompare(y.clipId));
}

const mark = (ok: boolean) => (ok ? 'đúng' : 'sai');

export function beforeAfterMarkdown(rows: readonly Row[]): string {
  const moved = (f: (r: Row) => boolean) => rows.filter(f).length;
  const out = [
    `Clip dev: ${rows.length} lượt chấm. Đúng → sai: ${moved((r) => r.beforeRight && !r.afterRight)}; ` +
      `sai → đúng: ${moved((r) => !r.beforeRight && r.afterRight)}; ` +
      `đúng trước và sau: ${moved((r) => r.beforeRight && r.afterRight)}; ` +
      `sai trước và sau: ${moved((r) => !r.beforeRight && !r.afterRight)}. ` +
      `Clip có byte video khác (dòng thứ hai trong clips.sha256): ${moved((r) => r.bytesChanged)}.`,
    '',
    '| clip | bài | loại | đúng setup | nhãn | trước | sau | trước → sau | byte video đổi |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  for (const r of rows) {
    const change =
      r.beforeRight === r.afterRight
        ? mark(r.afterRight)
        : `**${mark(r.beforeRight)} → ${mark(r.afterRight)}**`;
    out.push(
      `| ${r.clipId} | ${r.exercise} | ${r.kind} | ${r.onSetup === null ? '—' : r.onSetup ? 'có' : 'không'} | ` +
        `${r.label} | ${r.before} | ${r.after} | ${change} | ${r.bytesChanged ? 'có' : ''} |`
    );
  }
  return out.join('\n');
}

function main(beforeDir: string, afterDir: string) {
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const dev = (dir: string) =>
    evaluateAll(
      loadClips(dir, DETECTOR).filter(
        (c) => !c.synthetic && c.labels.split === 'dev'
      ),
      defs,
      views
    );
  const changed = changedBytes(
    readFileSync(path.join(ROOT, 'tools/device/clips.sha256'), 'utf8')
  );
  console.log(
    beforeAfterMarkdown(beforeAfterRows(dev(beforeDir), dev(afterDir), changed))
  );
}

if (require.main === module) {
  const [b, a] = process.argv.slice(2);
  if (!b || !a) {
    console.error('usage: beforeAfter.ts <before-fixtures> <after-fixtures>');
    process.exit(2);
  }
  main(path.resolve(b), path.resolve(a));
}
