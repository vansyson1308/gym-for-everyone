import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  ExerciseEngine,
  type EngineEvent,
  type EngineSnapshot,
  type ExerciseDef,
  type PoseFrame,
} from '@gfe/core';
import { lerp, renderSequence, toLandmarks } from '../../../core/src/synth';
import { squatBody } from '../../../core/src/__tests__/helpers';

export { squatBody };
import { SetSession, type SessionOptions, type SessionState } from '../session';
import type { CueMap, SessionContent } from '../coach';

export const ROOT = path.resolve(__dirname, '../../../..');

const readJson = <T>(p: string): T =>
  JSON.parse(readFileSync(path.join(ROOT, p), 'utf8')) as T;

export const def = (id: string): ExerciseDef =>
  readJson<ExerciseDef>(`content/exercises/${id}.json`);
export const CONTENT = readJson<SessionContent>(
  'content/coach/session/lines.json'
);
export const CUES = readJson<CueMap>('content/exercises/_cues.json');

export const ASPECT = 720 / 1280;

export const bodyHeight = (() => {
  const lm = toLandmarks(squatBody(178, 5), { aspect: ASPECT });
  const ys = lm.filter((p) => p.v > 0).map((p) => p.y);
  return Math.max(...ys) - Math.min(...ys);
})();

/** Dev-set knee noise floor in this figure (core doubleCount.test.ts). */
export const REAL_NOISE = 0.007;

export type RepPlan = { downMs: number; upMs: number; bottomKnee?: number };

/**
 * A squat set with a planned tempo per rep: lowering, 200 ms at the bottom,
 * lifting, then 500 ms standing. Smooth (cosine) motion within each phase.
 */
export function plannedSquat(
  plan: readonly RepPlan[],
  opts: { noise?: number; seed?: number; fps?: number; leadMs?: number } = {}
): PoseFrame[] {
  const lead = opts.leadMs ?? 1500;
  const segs: Array<{ t0: number; plan: RepPlan }> = [];
  let t = lead;
  for (const p of plan) {
    segs.push({ t0: t, plan: p });
    t += p.downMs + 200 + p.upMs + 500;
  }
  const total = t + 1500;
  const knee = (tm: number): number => {
    for (const s of segs) {
      const bottom = s.plan.bottomKnee ?? 85;
      const local = tm - s.t0;
      if (local < 0) break;
      const { downMs, upMs } = s.plan;
      if (local < downMs) {
        return lerp(
          178,
          bottom,
          (1 - Math.cos((Math.PI * local) / downMs)) / 2
        );
      }
      if (local < downMs + 200) return bottom;
      if (local < downMs + 200 + upMs) {
        const k = (local - downMs - 200) / upMs;
        return lerp(bottom, 178, (1 - Math.cos(Math.PI * k)) / 2);
      }
    }
    return 178;
  };
  return renderSequence(
    (tm) => {
      const k = knee(tm);
      return squatBody(k, lerp(5, 35, (178 - k) / 93));
    },
    total,
    { mirrorFarSide: 0.5 },
    {
      fps: opts.fps ?? 30,
      noise: (opts.noise ?? 0) * bodyHeight,
      seed: opts.seed ?? 3,
    }
  );
}

/** Runs frames through a fresh engine and a session; keeps every state. */
export function runSession(
  frames: readonly PoseFrame[],
  opts: Omit<SessionOptions, 'content' | 'cues'> &
    Partial<Pick<SessionOptions, 'content' | 'cues'>>
): { session: SetSession; states: SessionState[]; events: EngineEvent[] } {
  const engine = new ExerciseEngine(opts.def);
  const session = new SetSession({ content: CONTENT, cues: CUES, ...opts });
  const states: SessionState[] = [];
  const events: EngineEvent[] = [];
  for (const f of frames) {
    const ev = engine.process(f);
    events.push(...ev);
    states.push(
      session.update({
        t: f.t,
        events: ev,
        snapshot: engine.snapshot(),
        landmarks: f.lm,
        aspect: f.width / f.height,
      })
    );
  }
  return { session, states, events };
}

/** A minimal armed snapshot for event-only tests. */
export function snap(
  t: number,
  extra: Partial<EngineSnapshot> = {}
): EngineSnapshot {
  return {
    t,
    pose: 'ok',
    posture: 'ok',
    phase: null,
    view: 'side',
    viewMismatch: null,
    bodyMoved: false,
    angles: {},
    reps: { total: 0, valid: 0, partial: 0 },
    lastRep: null,
    hold: { holding: false, heldMs: 0, breaks: 0 },
    activeFaults: [],
    armed: true,
    ...extra,
  };
}
