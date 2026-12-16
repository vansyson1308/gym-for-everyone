/**
 * Finds, in the shipped preview data, the clip times at which each display
 * state first appears, by running the same Runner the page runs. The
 * Playwright screenshots and the showcase clip jump to these times, so the
 * pictures show real states, not staged ones.
 *
 * Output: .cache/web-demo/moments.json (run after `yarn assets`).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PoseFrame } from '@gfe/core';
import type { SessionState } from '@gfe/session';
import { EXERCISES } from '../src/lib/content';
import {
  decimate,
  toFrames,
  type PreviewData,
  type PreviewSetInfo,
} from '../src/lib/preview';
import { Runner } from '../src/lib/runner';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, '../public/data/preview');
const OUT = path.resolve(HERE, '../../../.cache/web-demo/moments.json');

const index = JSON.parse(
  readFileSync(path.join(DATA, 'index.json'), 'utf8')
) as {
  sets: PreviewSetInfo[];
};

function run(
  setId: string,
  fps?: number
): Array<{ t: number; s: SessionState }> {
  const info = index.sets.find((s) => s.id === setId);
  if (!info) throw new Error(`no preview set ${setId}`);
  const d = JSON.parse(
    readFileSync(path.join(DATA, `${setId}.json`), 'utf8')
  ) as PreviewData;
  let frames: PoseFrame[] = toFrames(d);
  if (fps !== undefined) frames = decimate(frames, fps);
  const r = new Runner({
    def: EXERCISES[info.exercise]!,
    locale: 'vi',
    source: d.src,
    targetReps: info.targetReps ?? null,
    targetHoldMs:
      info.targetHoldSec !== undefined ? info.targetHoldSec * 1000 : null,
  });
  return frames.map((f) => ({ t: f.t, s: r.feed(f, f.t).state }));
}

function first(
  setId: string,
  pred: (s: SessionState) => boolean,
  fps?: number
): number {
  const hit = run(setId, fps).find((x) => pred(x.s));
  if (!hit) throw new Error(`state not found in ${setId}`);
  return Math.ceil(hit.t);
}

export type Moment = { set: string; at: number; fps?: number; rest?: number };

const moments: Record<string, Moment> = {
  counting: {
    set: 'squat-clean',
    at: first(
      'squat-clean',
      (s) => s.reps.confirmed >= 4 && s.coach !== null && !s.correction
    ),
  },
  provisional: {
    set: 'pushup-hips',
    at: first('pushup-hips', (s) => s.reps.provisional !== null),
  },
  slowing: {
    set: 'pushup-slowing',
    at: first(
      'pushup-slowing',
      (s) => s.slowdown?.active === true && s.slowdown.message !== null
    ),
  },
  correction: {
    set: 'pushup-hips',
    at: first('pushup-hips', (s) => s.correction?.kind === 'form'),
  },
  summary: { set: 'pushup-slowing', at: 999_999, rest: 20_000 },
  timer: {
    set: 'squat-clean',
    fps: 5,
    at: first('squat-clean', (s) => s.support.timerMode, 5) + 1500,
  },
};

mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(moments, null, 2) + '\n');
console.log(JSON.stringify(moments, null, 2));
