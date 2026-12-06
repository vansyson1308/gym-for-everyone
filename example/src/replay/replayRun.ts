/**
 * Replay mode (MT-3, docs/adr/0005-device-lab.md): video frames decoded on
 * the phone go through the app's own detector (ML Kit on Android) and then
 * through the same DemoSession the camera demo uses. This file is the pure
 * part: it drives a frame source and builds the JSON report. The native
 * source is passed in, so the logic runs on Node in tests.
 */
import {
  poseFrameFromDetector,
  type EngineEvent,
  type ExerciseDef,
  type PoseSource,
} from '@gfe/core';
import { hasPerson } from '../camera-demo/mailbox';
import { isDetectorId, type DetectorId } from '../detectors';
import { DemoSession } from '../camera-demo/session';
import type { CueText } from '../content/exercises';
import { PerfSampler, type PerfSample } from '../diagnostics/perf';
import type { LandmarkRecorder } from './landmarkExport';

/** Mirrors NativePose / ReplayInfo / ReplayFrame of the native module. */
export type ReplayPose = {
  landmarks: { x: number; y: number; z: number; v: number }[];
  width: number;
  height: number;
  mirrored: boolean;
  inferenceMs: number;
};
export type ReplayVideoInfo = {
  path: string;
  durationMs: number;
  width: number;
  height: number;
  rotation: number;
  fps: number;
};
export type ReplayVideoFrame = {
  index: number;
  tMs: number;
  decodeMs: number;
  pose?: ReplayPose;
};

export interface ReplayFrameSource {
  open(path: string): Promise<ReplayVideoInfo>;
  next(): Promise<ReplayVideoFrame | undefined>;
  close(): void;
}

/**
 * One clip of a replay manifest (file is relative to the device-lab folder).
 * `detector` picks the ADR-0006 candidate for this clip (default ML Kit).
 */
export type ReplayClip = {
  id: string;
  exercise: string;
  file: string;
  detector: DetectorId;
};
export type ReplayManifest = { clips: ReplayClip[] };

/** Detector of a manifest clip without a `detector` field (R05/R06). */
export const LEGACY_MANIFEST_DETECTOR: DetectorId = 'mlkit';

export function parseManifest(text: string): ReplayManifest {
  const raw: unknown = JSON.parse(text);
  const clips = (raw as { clips?: unknown }).clips;
  if (!Array.isArray(clips))
    throw new Error('manifest: "clips" must be an array');
  return {
    clips: clips.map((c, i) => {
      const { id, exercise, file, detector } = (c ?? {}) as Record<
        string,
        unknown
      >;
      if (detector !== undefined && !isDetectorId(detector)) {
        throw new Error(`manifest: clip ${i} has unknown detector`);
      }
      if (
        typeof id !== 'string' ||
        typeof exercise !== 'string' ||
        typeof file !== 'string' ||
        !/^[A-Za-z0-9._-]+$/.test(file)
      ) {
        throw new Error(`manifest: clip ${i} needs string id, exercise, file`);
      }
      return {
        id,
        exercise,
        file,
        // Manifests before R07 had no detector field and meant ML Kit.
        detector: detector ?? LEGACY_MANIFEST_DETECTOR,
      };
    }),
  };
}

const inFlight = new Map<string, Promise<unknown>>();

/**
 * Runs `start` once per key for the life of the JS runtime (R07). Android
 * can destroy and recreate the activity while the JS runtime lives on; the
 * replay screen then mounts again. Without this guard a second runner
 * starts next to the first and both pull frames from the one native
 * decoder, so each sees part of the clip.
 */
export function singleFlight<T>(
  key: string,
  start: () => Promise<T>
): Promise<T> {
  const running = inFlight.get(key);
  if (running) return running as Promise<T>;
  const p = start();
  inFlight.set(key, p);
  return p;
}

export type ReplayReport = {
  id: string;
  exercise: string;
  /** Landmark family (PoseFrame.src). */
  detector: PoseSource;
  /** ADR-0006 candidate that ran. */
  detectorId: DetectorId;
  video: ReplayVideoInfo;
  frames: number;
  /** Frames where the detector found a person. */
  framesWithPose: number;
  reps: { total: number; valid: number; partial: number; rejected: number };
  /** Video time (ms) at which each rep was counted. */
  repTimesMs: number[];
  /**
   * Video time (ms) at which each rep would have been counted live (the
   * first rep of a set is reported when the second confirms it). Scored
   * like `yarn eval:fixtures` (R06).
   */
  repCountMs: number[];
  /** Every FORM_FAULT onset, spoken or not (R06, M1-7 on ML Kit). */
  faultEvents: { tMs: number; ruleId: string; announce: boolean }[];
  /** Hold exercises: time held (ms), else 0. */
  heldMs: number;
  /** Posture changes over video time. */
  posture: { tMs: number; posture: string }[];
  faults: { ruleId: string; count: number }[];
  perf: {
    wallMs: number;
    /** Frames processed per wall-clock second (decode + detect + JS). */
    detectFps: number;
    inferP50: number | null;
    inferP95: number | null;
    decodeP50: number | null;
    /** DemoSession.handle time per frame (JS work). */
    jsP95: number | null;
    /** Native call round trip minus decode and inference (bridge + queue). */
    hopP95: number | null;
  };
};

function pct(values: number[], p: number): number | null {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const rank = (p / 100) * (v.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return Math.round((v[lo]! + (v[hi]! - v[lo]!) * (rank - lo)) * 10) / 10;
}

export type RunOptions = {
  now?: () => number;
  detector?: PoseSource;
  /** Records every frame's landmarks in the fixture format (R07). */
  recorder?: LandmarkRecorder;
  /** Called with a GFE_PERF sample about once a second (wall time). */
  onSample?: (s: PerfSample) => void;
  locale?: 'vi' | 'en';
};

export async function runReplayClip(
  clip: ReplayClip,
  path: string,
  def: ExerciseDef,
  cues: Readonly<Record<string, CueText>>,
  source: ReplayFrameSource,
  opts: RunOptions = {}
): Promise<ReplayReport> {
  const now = opts.now ?? Date.now;
  const detector = opts.detector ?? 'mlkit';
  const session = new DemoSession(def, cues, opts.locale ?? 'vi', {
    targetHoldMs: (def.defaults.holdSec ?? 30) * 1000,
  });
  const sampler = new PerfSampler('replay');
  const infer: number[] = [];
  const decode: number[] = [];
  const js: number[] = [];
  const hop: number[] = [];
  const repTimesMs: number[] = [];
  const repCountMs: number[] = [];
  const faultEvents: ReplayReport['faultEvents'] = [];
  const posture: { tMs: number; posture: string }[] = [];
  let frames = 0;
  let withPose = 0;
  let detections = 0;

  const t0 = now();
  const video = await source.open(path);
  try {
    for (;;) {
      const tReq = now();
      const f = await source.next();
      const tGot = now();
      if (!f) break;
      frames++;
      decode.push(f.decodeMs);
      opts.recorder?.add(f.tMs, f.pose, video);
      // The detector ran when a pose came back (MT-4: also without a person,
      // then every landmark has v = 0).
      const inferMs = f.pose?.inferenceMs ?? null;
      if (f.pose) {
        detections++;
        infer.push(f.pose.inferenceMs);
      }
      const person = hasPerson(f.pose);
      if (person) withPose++;
      hop.push(Math.max(0, tGot - tReq - f.decodeMs - (inferMs ?? 0)));
      const frame =
        person && f.pose
          ? poseFrameFromDetector(f.pose, f.tMs, detector)
          : null;
      const state = session.handle(frame, f.tMs);
      const tDone = now();
      js.push(tDone - tGot);
      for (const e of state.events as EngineEvent[]) {
        if (e.type === 'REP_DONE') {
          repTimesMs.push(Math.round(e.t));
          repCountMs.push(Math.round(e.rep.countT));
        }
        if (e.type === 'FORM_FAULT') {
          faultEvents.push({
            tMs: Math.round(e.t),
            ruleId: e.ruleId,
            announce: e.announce,
          });
        }
      }
      const p = state.snapshot.posture;
      if (posture.length === 0 || posture[posture.length - 1]!.posture !== p) {
        posture.push({ tMs: Math.round(f.tMs), posture: p });
      }
      sampler.result(tDone, inferMs, tDone - tGot);
      const s = sampler.flush(tDone, { frames, detections, dropped: 0 });
      if (s) opts.onSample?.(s);
    }
  } finally {
    source.close();
  }
  const wallMs = Math.max(1, now() - t0);
  const last = sampler.flush(now(), { frames, detections, dropped: 0 }, true);
  if (last) opts.onSample?.(last);

  const summary = session.summary();
  return {
    id: clip.id,
    exercise: clip.exercise,
    detector,
    detectorId: clip.detector,
    video,
    frames,
    framesWithPose: withPose,
    reps: {
      total: summary.reps.total,
      valid: summary.reps.valid,
      partial: summary.reps.partial,
      rejected: summary.reps.rejected,
    },
    repTimesMs,
    repCountMs,
    faultEvents,
    heldMs: Math.round(summary.hold?.heldMs ?? 0),
    posture,
    faults: session
      .faultList()
      .map((f) => ({ ruleId: f.ruleId, count: f.count })),
    perf: {
      wallMs,
      detectFps: Math.round((frames * 10000) / wallMs) / 10,
      inferP50: pct(infer, 50),
      inferP95: pct(infer, 95),
      decodeP50: pct(decode, 50),
      jsP95: pct(js, 95),
      hopP95: pct(hop, 95),
    },
  };
}
