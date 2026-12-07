/**
 * Per-clip diagnosis (R09 step d): the counter signal's turning points, the
 * posture gate and the reps the engine counts, side by side, so a lost or
 * extra rep can be traced to its cycle. Dev clips only.
 *
 *   yarn tsx tools/fixtures/diagnose.ts <clip-id> [exercise] \
 *     [--detector mp-full] [--fps 10 | --camera-fps 30 --busy-ms 78] \
 *     [--downsample 10] [--noise 0.004] [--seed 1]
 */
import * as path from 'node:path';
import {
  ExerciseEngine,
  sourceSupport,
  type CameraView,
  type CounterSignal,
  type EngineEvent,
  type ExerciseDef,
  type PoseFrame,
} from '@gfe/core';
import { loadClips, loadDefs, type Clip } from './evalLib';
import { transformFrames, type Condition } from './gates';
import { FPS_GRID, type PipelineCell } from './simulate';

const ROOT = path.resolve(__dirname, '../..');

export type Extreme = { t: number; v: number; kind: 'top' | 'bottom' };

/**
 * Turning points of `xs` that move at least `min` from the previous one
 * (zig-zag). Offline, for diagnosis only: it sees the whole clip.
 */
export function zigzag(
  xs: ReadonlyArray<{ t: number; v: number }>,
  min: number
): Extreme[] {
  const out: Extreme[] = [];
  let hi: { t: number; v: number } | null = null;
  let lo: { t: number; v: number } | null = null;
  let dir: 0 | 1 | -1 = 0;
  for (const s of xs) {
    if (!Number.isFinite(s.v)) continue;
    if (!hi || s.v > hi.v) hi = s;
    if (!lo || s.v < lo.v) lo = s;
    if (dir >= 0 && hi.v - s.v >= min) {
      out.push({ ...hi, kind: 'top' });
      dir = -1;
      lo = s;
      hi = s;
    } else if (dir <= 0 && s.v - lo.v >= min) {
      out.push({ ...lo, kind: 'bottom' });
      dir = 1;
      hi = s;
      lo = s;
    }
  }
  return out;
}

export type Trace = {
  samples: Array<{
    t: number;
    v: number;
    posture: string;
    phase: string | null;
  }>;
  events: EngineEvent[];
  /** Counter signal of the view the engine settled on most of the clip. */
  signal: CounterSignal | null;
};

/** Runs the engine and records the counter signal per frame. */
export function traceClip(
  frames: readonly PoseFrame[],
  def: ExerciseDef
): Trace {
  const source = frames[0]?.src ?? 'mediapipe';
  const adapted = sourceSupport(def, source).def;
  if (!adapted) throw new Error(`${def.id} is blocked on ${source}`);
  const engine = new ExerciseEngine(def, { source });
  const snaps = frames.map((f) => {
    const ev = engine.process(f);
    return { f, ev, s: engine.snapshot() };
  });
  const views = new Map<string, number>();
  for (const { s } of snaps) {
    if (s.view) views.set(s.view, (views.get(s.view) ?? 0) + 1);
  }
  const view = ([...views.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ??
    adapted.camera.view) as CameraView;
  const signal =
    adapted.counter?.signals[view]?.[0] ??
    adapted.counter?.signals[adapted.camera.view]?.[0] ??
    null;
  return {
    samples: snaps.map(({ f, s }) => ({
      t: f.t,
      v: signal ? (s.angles[signal.measure] ?? Number.NaN) : Number.NaN,
      posture: s.posture,
      phase: s.phase,
    })),
    events: snaps.flatMap((x) => x.ev),
    signal,
  };
}

const fmt = (n: number, d = 2) =>
  Number.isFinite(n) ? n.toFixed(d) : String(n);

function main(argv: string[]): void {
  const pos = argv.filter(
    (a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--')
  );
  const flag = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const [id, exerciseArg] = pos;
  if (!id) throw new Error('usage: diagnose <clip-id> [exercise] [flags]');
  const detector = flag('detector');
  const clip: Clip | undefined = loadClips(
    path.join(ROOT, 'fixtures'),
    detector === 'mediapipe' ? undefined : detector
  ).find((c) => c.id === id);
  if (!clip) throw new Error(`no clip ${id} for ${detector ?? 'mediapipe'}`);
  if (clip.labels.split === 'holdout') {
    throw new Error(`${id} is holdout: never diagnosed`);
  }
  const ev =
    clip.labels.evaluate.find((e) => e.exercise === exerciseArg) ??
    clip.labels.evaluate[0]!;
  const def = loadDefs(path.join(ROOT, 'content/exercises')).get(ev.exercise)!;
  const fps = flag('fps');
  let cell: PipelineCell | undefined;
  if (fps) cell = FPS_GRID[Number(fps)]?.[0];
  if (flag('camera-fps')) {
    cell = {
      cameraFps: Number(flag('camera-fps')),
      busyMs: Number(flag('busy-ms') ?? 0),
    } as PipelineCell;
  }
  const cond: Condition = {
    cell,
    downsampleFps: flag('downsample') ? Number(flag('downsample')) : undefined,
    noise: flag('noise') ? { sigma: Number(flag('noise')) } : undefined,
  };
  const seed = Number(flag('seed') ?? 1);
  const frames = transformFrames(clip.frames, cond, seed);
  const { samples, events, signal: sig } = traceClip(frames, def);
  const min = sig?.minAmplitude ?? 0;
  const scale =
    sig?.scale === 'rest'
      ? (samples.find((s) => Number.isFinite(s.v))?.v ?? 1)
      : 1;
  const ext = zigzag(samples, (min * scale) / 2);
  const reps = events.flatMap((e) => (e.type === 'REP_DONE' ? [e.rep] : []));
  const dur = (frames.at(-1)?.t ?? 0) - (frames[0]?.t ?? 0);
  console.log(
    `${id} · ${ev.exercise} · ${detector ?? 'mediapipe'} · ${frames.length} frames / ${(dur / 1000).toFixed(1)} s (${fmt((frames.length * 1000) / Math.max(dur, 1), 1)} fps) · label ${ev.reps ?? ev.holdMs ?? '-'} · counted ${reps.length}`
  );
  console.log(
    `signal ${sig?.measure} ${sig?.direction} min ${min}; turning points (zig-zag ≥ min/2):`
  );
  for (const e of ext) {
    const inRep = reps.find((r) => e.t >= r.startT && e.t <= r.endT);
    console.log(
      `  ${(e.t / 1000).toFixed(2).padStart(6)} s ${e.kind.padEnd(6)} ${fmt(e.v, scale === 1 ? 1 : 3).padStart(7)}  ${inRep ? `rep #${inRep.index}` : ''}`
    );
  }
  console.log('events:');
  for (const e of events) {
    if (e.type === 'REP_DONE') {
      const r = e.rep;
      console.log(
        `  ${(e.t / 1000).toFixed(2).padStart(6)} s REP #${r.index} ${(r.startT / 1000).toFixed(2)}–${(r.endT / 1000).toFixed(2)} rom ${r.romAngle} ${r.outcome}`
      );
    } else if (e.type !== 'FORM_FAULT' && e.type !== 'PHASE') {
      console.log(`  ${(e.t / 1000).toFixed(2).padStart(6)} s ${e.type}`);
    }
  }
}

if (require.main === module) main(process.argv.slice(2));
