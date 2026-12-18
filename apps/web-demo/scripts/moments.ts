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
  freezeAt,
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
  fps?: number,
  freeze?: number
): Array<{ t: number; s: SessionState }> {
  const info = index.sets.find((s) => s.id === setId);
  if (!info) throw new Error(`no preview set ${setId}`);
  const d = JSON.parse(
    readFileSync(path.join(DATA, `${setId}.json`), 'utf8')
  ) as PreviewData;
  let frames: PoseFrame[] = toFrames(d);
  if (freeze !== undefined) frames = freezeAt(frames, freeze);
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
  fps?: number,
  freeze?: number
): number {
  const hit = run(setId, fps, freeze).find((x) => pred(x.s));
  if (!hit) throw new Error(`state not found in ${setId}`);
  return Math.ceil(hit.t);
}

export type Moment = {
  set: string;
  at: number;
  fps?: number;
  rest?: number;
  /** `firstRep` only: when the first rep's movement ends, ms of the clip. */
  repEndMs?: number;
  /** The person stops moving at this clip time, ms (the page's `freeze`). */
  freeze?: number;
};

/**
 * The first rep of a set (E5 of docs/MVP_CHECKLIST.md): the clip time its
 * movement ends (the end of the first cycle the engine holds or counts) and
 * the clip time the count first shows a number.
 */
function firstRep(setId: string, targetReps: number): Moment {
  const info = index.sets.find((s) => s.id === setId);
  if (!info) throw new Error(`no preview set ${setId}`);
  const d = JSON.parse(
    readFileSync(path.join(DATA, `${setId}.json`), 'utf8')
  ) as PreviewData;
  const r = new Runner({
    def: EXERCISES[info.exercise]!,
    locale: 'vi',
    source: d.src,
    targetReps,
  });
  let repEndMs: number | null = null;
  for (const f of toFrames(d)) {
    const step = r.feed(f, f.t);
    for (const e of step.events) {
      if (repEndMs !== null) break;
      if (e.type === 'REP_PENDING') repEndMs = e.endT;
      if (e.type === 'REP_DONE') repEndMs = e.rep.endT;
    }
    if (step.state.reps.shown > 0) {
      if (repEndMs === null) throw new Error('a number before any rep');
      return { set: setId, at: Math.ceil(f.t), repEndMs: Math.round(repEndMs) };
    }
  }
  throw new Error(`no rep shown in ${setId}`);
}

// "Thử ngay 5 squat" replays this set with a target of 5 (viral.spec.ts).
const rep1 = firstRep('squat-clean', 5);
/** One rep, then the person stands still: the count is taken back. */
const STOP_AFTER_REP1 = rep1.at + 300;

const moments: Record<string, Moment> = {
  firstRep: rep1,
  // ADR-0020 rule 5: the neutral "counting again" note (shown for 3 s).
  recount: {
    set: 'squat-clean',
    freeze: STOP_AFTER_REP1,
    at:
      first(
        'squat-clean',
        (s) => s.reps.withdrawn !== null,
        undefined,
        STOP_AFTER_REP1
      ) + 200,
  },
  counting: {
    set: 'squat-clean',
    at: first(
      'squat-clean',
      (s) => s.reps.confirmed >= 4 && s.coach !== null && !s.correction
    ),
  },
  provisional: {
    set: 'pushup-hips',
    at: first('pushup-hips', (s) => s.reps.held > 0),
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
  summary: { set: 'pushup-hips', at: 999_999, rest: 20_000 },
  timer: {
    set: 'squat-clean',
    fps: 5,
    at: first('squat-clean', (s) => s.support.timerMode, 5) + 1500,
  },
};

mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(moments, null, 2) + '\n');
console.log(JSON.stringify(moments, null, 2));
