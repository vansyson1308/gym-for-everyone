/**
 * R14 part C: the holdout meter's rehearsal on `data/rehearsal` (6 dev
 * clips under `<dev id>-rehearsal`) must give the dev numbers. For every
 * landmark file of one rehearsal generation, the dev replay of the same clip
 * and profile (same engine): are the landmarks identical, and what does the
 * engine (current content) count, flag and hold on each, with the dev labels.
 *
 *   yarn tsx tools/device/rehearsalCompare.ts <rehearsal landmarks dir> \
 *     <dev replay-fixtures dir>
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { PoseFrame } from '@gfe/core';
import {
  applyWindow,
  evaluateClip,
  loadClips,
  loadDefs,
  readManifestViews,
  type Clip,
} from '../fixtures/evalLib';

const ROOT = path.resolve(__dirname, '../..');
export const SUFFIX = '-rehearsal';

/** `squat-x-rehearsal.mp-full-deg-dark.landmarks.json` → dev id, variant. */
export function parseName(
  file: string
): { id: string; variant: string } | null {
  const m = /^(.+)\.(mp-full(?:-[a-z0-9.-]+)?)\.landmarks\.json$/.exec(file);
  if (!m || !m[1]!.endsWith(SUFFIX)) return null;
  return { id: m[1]!.slice(0, -SUFFIX.length), variant: m[2]! };
}

export type Outcome = {
  /** Reps counted (null for a hold). */
  reps: number | null;
  /** Fault episodes reported. */
  faults: number;
  heldMs: number | null;
};

export type CompareRow = {
  clip: string;
  exercise: string;
  variant: string;
  identical: boolean;
  label: number | null;
  rehearsal: Outcome;
  dev: Outcome;
};

const same = (a: Outcome, b: Outcome) =>
  a.reps === b.reps && a.faults === b.faults && a.heldMs === b.heldMs;

export function compareMarkdown(rows: readonly CompareRow[]): string {
  const fmt = (o: Outcome) =>
    `${o.reps ?? '—'} / ${o.faults} / ${o.heldMs === null ? '—' : `${(o.heldMs / 1000).toFixed(2)} s`}`;
  const diff = rows.filter((r) => !same(r.rehearsal, r.dev)).length;
  const ident = rows.filter((r) => r.identical).length;
  return [
    `Tệp landmark: ${rows.length} · giống hệt dev: ${ident} · số đếm / lỗi / giữ khác dev: ${diff}`,
    '',
    '| clip | bài | bản | landmark giống hệt | nhãn | tập dượt: rep / lỗi / giữ | dev: rep / lỗi / giữ | bằng nhau |',
    '|---|---|---|---|---|---|---|---|',
    ...rows.map(
      (r) =>
        `| ${r.clip} | ${r.exercise} | ${r.variant} | ${r.identical ? 'có' : '**không**'} | ${r.label ?? '—'} | ${fmt(r.rehearsal)} | ${fmt(r.dev)} | ${same(r.rehearsal, r.dev) ? 'có' : '**không**'} |`
    ),
  ].join('\n');
}

function outcome(
  clip: Clip,
  frames: PoseFrame[],
  defs: ReturnType<typeof loadDefs>,
  views: Map<string, string>,
  exercise: string
): Outcome {
  const ev = clip.labels.evaluate.find((e) => e.exercise === exercise)!;
  const r = evaluateClip(
    { ...clip, frames: applyWindow(frames, clip.labels.window) },
    ev,
    defs.get(exercise)!,
    views.get(clip.id) ?? null
  );
  return {
    reps: r.mode === 'rep' ? r.predReps : null,
    faults: r.faultTruePos + r.faultFalsePos,
    heldMs: r.predHoldMs,
  };
}

export function compare(rehDir: string, devDir: string): CompareRow[] {
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const clips = new Map(
    loadClips(path.join(ROOT, 'fixtures')).map((c) => [c.id, c])
  );
  const rows: CompareRow[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    )) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) {
        walk(full);
        continue;
      }
      const n = parseName(e.name);
      const clip = n && clips.get(n.id);
      if (!n || !clip) continue;
      const devFile = path.join(
        devDir,
        path.relative(rehDir, d),
        e.name.replace(SUFFIX, '')
      );
      if (!existsSync(devFile)) continue;
      const a = JSON.parse(readFileSync(full, 'utf8')) as {
        frames: PoseFrame[];
      };
      const b = JSON.parse(readFileSync(devFile, 'utf8')) as {
        frames: PoseFrame[];
      };
      for (const ev of clip.labels.evaluate) {
        rows.push({
          clip: n.id,
          exercise: ev.exercise,
          variant: n.variant,
          identical: JSON.stringify(a.frames) === JSON.stringify(b.frames),
          label: ev.reps ?? null,
          rehearsal: outcome(clip, a.frames, defs, views, ev.exercise),
          dev: outcome(clip, b.frames, defs, views, ev.exercise),
        });
      }
    }
  };
  walk(rehDir);
  return rows;
}

if (require.main === module) {
  const [reh, dev] = process.argv.slice(2);
  if (!reh || !dev) {
    console.error(
      'usage: rehearsalCompare.ts <rehearsal landmarks dir> <dev replay-fixtures dir>'
    );
    process.exit(2);
  }
  console.log(compareMarkdown(compare(reh, dev)));
}
