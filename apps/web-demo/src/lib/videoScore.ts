/**
 * Scores a local video in the browser (MS-2 "Chấm video"): the video is
 * stepped frame by frame (seek), each frame goes through the detector and the
 * same engine + session as the other modes. Nothing leaves the page.
 */
import type { ExerciseDef, KneeSetReport, PoseFrame } from '@gfe/core';
import type { Locale, SessionState } from '@gfe/session';
import type { Detector } from './detector';
import { sampleLuma } from './detector';
import { Runner } from './runner';

export type VideoProgress = {
  t: number;
  durationMs: number;
  frame: PoseFrame | null;
  state: SessionState;
  postureOk: boolean;
};

export type VideoResult = {
  state: SessionState;
  frames: number;
  framesWithPerson: number;
  /** Mean luma of sampled frames (0..255) and mean visibility of key joints. */
  meanLuma: number;
  meanKeyVisibility: number | null;
  /** Joint coordinates per frame (no image): [t, x0, y0, v0, …]. */
  landmarks: number[][];
  /** Per-rep knee values (ADR-0025), for exercises with a knee report. */
  knee: KneeSetReport | null;
  wallMs: number;
};

const KEY = [11, 12, 23, 24, 25, 26, 27, 28];

function seek(video: HTMLVideoElement, s: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      video.removeEventListener('seeked', done);
      resolve();
    };
    video.addEventListener('seeked', done);
    video.currentTime = s;
  });
}

export async function scoreVideo(opts: {
  video: HTMLVideoElement;
  detector: Detector;
  def: ExerciseDef;
  locale: Locale;
  fps?: number;
  onProgress?: (p: VideoProgress) => void;
  signal?: { aborted: boolean };
}): Promise<VideoResult> {
  const { video, detector, def } = opts;
  const fps = opts.fps ?? 30;
  const t0 = performance.now();
  if (video.readyState < 1) {
    await new Promise((r) =>
      video.addEventListener('loadedmetadata', r, { once: true })
    );
  }
  const durationMs = Math.floor(video.duration * 1000);
  const runner = new Runner({ def, locale: opts.locale, armed: true });
  const canvas = document.createElement('canvas');
  const landmarks: number[][] = [];
  let withPerson = 0;
  let lumaSum = 0;
  let lumaN = 0;
  let visSum = 0;
  let visN = 0;
  let n = 0;
  let state = runner.session.state();
  for (let tm = 0; tm <= durationMs; tm += 1000 / fps) {
    if (opts.signal?.aborted) break;
    await seek(video, tm / 1000);
    const t = Math.round(tm);
    const f = detector.detect(video, t);
    n++;
    if (n % 5 === 1) {
      lumaSum += sampleLuma(video, canvas);
      lumaN++;
    }
    if (f) {
      withPerson++;
      for (const i of KEY) {
        visSum += f.lm[i]!.v;
        visN++;
      }
      landmarks.push([
        t,
        ...f.lm.flatMap((p) => [round(p.x), round(p.y), round(p.v)]),
      ]);
    }
    const step = runner.feed(f, t);
    state = step.state;
    opts.onProgress?.({
      t,
      durationMs,
      frame: f,
      state,
      postureOk: step.snapshot.posture === 'ok',
    });
  }
  state = runner.session.finish(durationMs);
  return {
    state,
    frames: n,
    framesWithPerson: withPerson,
    meanLuma: lumaN ? lumaSum / lumaN : 0,
    meanKeyVisibility: visN ? visSum / visN : null,
    landmarks,
    knee: runner.knee(),
    wallMs: performance.now() - t0,
  };
}

const round = (x: number) => Math.round(x * 10000) / 10000;
