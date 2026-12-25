/**
 * How many frames of the real prone clips (plank and push-up, dev set) show
 * every joint that the clock of a plank needs: the ground for HOLD_MIN_SIGHT
 * in packages/core/src/engine.ts (ADR-0033). It measures how well people were
 * seen, not how well they held.
 *
 * Usage: yarn tsx tools/fixtures/holdSight.ts
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  clockUnseen,
  HOLD_MIN_SIGHT,
  HOLD_SIGHT_MS,
  type ExerciseDef,
  type PoseFrame,
} from '@gfe/core';
import { APP_DETECTOR, readJsonMaybeGz } from './evalLib';

const ROOT = path.resolve(__dirname, '../..');
const DETECTORS = [APP_DETECTOR, 'mlkit', 'mp-lite', ''] as const;

type Row = { id: string; whole: number; worst: number | null; gapMs: number };

/** Share of `ok` frames, whole and in the worst window; the longest gap. */
export function sight(
  frames: ReadonlyArray<{ t: number; ok: boolean }>
): Omit<Row, 'id'> {
  let worst: number | null = null;
  let gapMs = 0;
  let lost: number | null = null;
  let i = 0;
  let seen = 0;
  let all = 0;
  frames.forEach((f, j) => {
    seen += f.ok ? 1 : 0;
    all += f.ok ? 1 : 0;
    while (f.t - frames[i]!.t > HOLD_SIGHT_MS) seen -= frames[i++]!.ok ? 1 : 0;
    if (f.t - frames[0]!.t >= HOLD_SIGHT_MS)
      worst = Math.min(worst ?? 1, seen / (j + 1 - i));
    if (f.ok) lost = null;
    else {
      lost ??= f.t;
      gapMs = Math.max(gapMs, f.t - lost);
    }
  });
  return { whole: all / Math.max(1, frames.length), worst, gapMs };
}

export function rows(plank: ExerciseDef, detector: string): Row[] {
  const out: Row[] = [];
  for (const ex of ['plank', 'pushup']) {
    const dir = path.join(ROOT, 'fixtures', ex);
    for (const file of readdirSync(dir).sort()) {
      if (!file.endsWith('.labels.json')) continue;
      const labels = readJsonMaybeGz(path.join(dir, file)) as {
        id: string;
        split: string;
      };
      if (labels.split !== 'dev') continue;
      const name = detector
        ? `${labels.id}.${detector}.landmarks.json.gz`
        : `${labels.id}.landmarks.json`;
      // Not every clip has a replay of every detector.
      if (!existsSync(path.join(dir, name))) continue;
      const { frames } = readJsonMaybeGz(path.join(dir, name)) as {
        frames: PoseFrame[];
      };
      out.push({
        id: labels.id,
        ...sight(
          frames.map((f) => ({
            t: f.t,
            ok: f.lm.length > 0 && clockUnseen(plank, f.lm) === null,
          }))
        ),
      });
    }
  }
  return out;
}

if (require.main === module) {
  const plank = JSON.parse(
    readFileSync(path.join(ROOT, 'content/exercises/plank.json'), 'utf8')
  ) as ExerciseDef;
  const pct = (x: number) => `${(100 * x).toFixed(0)} %`;
  for (const detector of DETECTORS) {
    const all = rows(plank, detector);
    const low = [...all].sort((a, b) => (a.worst ?? 1) - (b.worst ?? 1));
    console.log(
      `${detector || 'mediapipe (python)'}: ${all.length} clips, seen in all frames: ` +
        `${all.filter((x) => x.whole === 1).length}, least whole clip ` +
        `${pct(Math.min(...all.map((x) => x.whole)))}, clips with a ` +
        `${HOLD_SIGHT_MS / 1000} s window under ${pct(HOLD_MIN_SIGHT)}: ` +
        `${all.filter((x) => (x.worst ?? 1) < HOLD_MIN_SIGHT).length}`
    );
    for (const x of low.slice(0, 3))
      console.log(
        `  ${x.id}: whole ${pct(x.whole)}, worst window ` +
          `${x.worst === null ? '-' : pct(x.worst)}, longest gap ${Math.round(x.gapMs)} ms`
      );
  }
}
