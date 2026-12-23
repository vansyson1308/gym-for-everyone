/** Frames and a clock for the guided workout in Node. */
import type { PoseFrame } from '@gfe/core';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { GuidedRun } from '../lib/guidedRun';

const APP = path.resolve(__dirname, '../..');
const ROOT = path.resolve(APP, '../..');

/**
 * A preview set's frames as scripts/prepare-assets.ts writes them (that
 * output is not in the repository): the set's dev clip from fixtures/,
 * inside its scoring window, from t 0, joints rounded to 4 decimals.
 */
export function frames(id: string): PoseFrame[] {
  const { sets } = JSON.parse(
    readFileSync(path.join(APP, 'previewSets.json'), 'utf8')
  ) as { sets: Array<{ id: string; clip: string; exercise: string }> };
  const set = sets.find((x) => x.id === id)!;
  const base = path.join(ROOT, 'fixtures', set.exercise, set.clip);
  const labels = JSON.parse(readFileSync(`${base}.labels.json`, 'utf8')) as {
    window?: { fromMs: number; toMs: number };
  };
  const doc = JSON.parse(
    gunzipSync(readFileSync(`${base}.mp-full.landmarks.json.gz`)).toString(
      'utf8'
    )
  ) as { frames: PoseFrame[] };
  const w = labels.window;
  const kept = w
    ? doc.frames.filter((f) => f.t >= w.fromMs && f.t <= w.toMs)
    : doc.frames;
  const t0 = kept[0]?.t ?? 0;
  const r = (x: number) => Math.round(x * 10000) / 10000;
  return kept.map((f) => ({
    t: f.t - t0,
    lm: f.lm.map((p) => ({ x: r(p.x), y: r(p.y), v: r(p.v) })),
    src: f.src,
    width: f.width,
    height: f.height,
    mirrored: false,
  }));
}

/** All frames of a dev clip, as recorded. */
export function clip(exercise: string, name: string): PoseFrame[] {
  const file = `${name}.mp-full.landmarks.json.gz`;
  const doc = JSON.parse(
    gunzipSync(
      readFileSync(path.join(ROOT, 'fixtures', exercise, file))
    ).toString('utf8')
  ) as { frames: PoseFrame[] };
  return doc.frames;
}

export function drive(run: GuidedRun, from: number, to: number, step = 33) {
  for (let t = from; t <= to; t += step) run.tick(t);
  return to;
}
