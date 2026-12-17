/**
 * Detector measurement page (R12 part D, CI only; not linked from the demo).
 * The CI script (scripts/measure-clips.ts) hands it a same-origin clip URL
 * and the clip's frame times; every frame goes through the demo's own
 * detector (src/lib/detector.ts, the app's model, CPU delegate) and the page
 * returns joint coordinates and frame brightness. Nothing is sent anywhere:
 * the result is returned to the script that called it.
 */
import {
  DETAILED_FACE_LANDMARKS,
  LANDMARK_COUNT,
  type Landmark,
} from '@gfe/core';
import {
  createDetector,
  loadModel,
  sampleLuma,
  type Delegate,
} from './lib/detector';
import { rgbaStats, type RgbStats } from './lib/frameStats';

const KEY = [11, 12, 23, 24, 25, 26, 27, 28];
const FACE = new Set(DETAILED_FACE_LANDMARKS);

export type MeasuredFrame = { t: number; lm: Landmark[] };
/** One frame's image statistics at full video size (R13 part E b). */
export type FrameStatsLine = {
  i: number;
  t: number;
  w: number;
  h: number;
  rgb: RgbStats;
};
export type Measurement = {
  delegate: string;
  frames: MeasuredFrame[];
  /** Frames with a person. */
  withPerson: number;
  /** Mean frame brightness (BT.601 luma, 0–255) over sampled frames. */
  meanLuma: number;
  /** Mean visibility of the 8 key joints over frames with a person. */
  meanKeyVisibility: number | null;
  wallMs: number;
  /** Per-frame statistics, when asked for. */
  stats?: FrameStatsLine[];
};

declare global {
  interface Window {
    __gfeMeasure?: (
      url: string,
      timesMs: number[],
      delegate?: Delegate,
      withStats?: boolean
    ) => Promise<Measurement>;
  }
}

let model: Uint8Array | null = null;

function seek(video: HTMLVideoElement, s: number): Promise<void> {
  return new Promise((resolve) => {
    video.addEventListener('seeked', () => resolve(), { once: true });
    video.currentTime = s;
  });
}

const r4 = (x: number) => Math.round(x * 10000) / 10000;

window.__gfeMeasure = async (
  url,
  timesMs,
  delegate = 'CPU',
  withStats = false
) => {
  const t0 = performance.now();
  model ??= await loadModel();
  // A fresh landmarker per clip: VIDEO mode keeps tracking state.
  const det = await createDetector(delegate, model);
  const blob = await (await fetch(url)).blob();
  const src = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = src;
  await new Promise((r) =>
    video.addEventListener('loadeddata', r, { once: true })
  );
  const canvas = document.createElement('canvas');
  const full = document.createElement('canvas');
  const stats: FrameStatsLine[] = [];
  const frames: MeasuredFrame[] = [];
  let withPerson = 0;
  let lumaSum = 0;
  let lumaN = 0;
  let visSum = 0;
  let visN = 0;
  try {
    for (let i = 0; i < timesMs.length; i++) {
      const tm = timesMs[i]!;
      // Just after the frame's presentation time: that frame is shown.
      await seek(video, (tm + 1) / 1000);
      const f = det.detect(video, Math.round(tm) + 1);
      if (withStats) {
        // The frame the detector was given, drawn at its own size; only
        // the sums leave this function.
        const w = video.videoWidth;
        const h = video.videoHeight;
        full.width = w;
        full.height = h;
        const ctx = full.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(video, 0, 0, w, h);
        const rgb = rgbaStats(ctx.getImageData(0, 0, w, h).data);
        stats.push({ i, t: Math.round(tm), w, h, rgb });
      }
      if (i % 5 === 0) {
        lumaSum += sampleLuma(video, canvas);
        lumaN++;
      }
      if (f) {
        withPerson++;
        for (const k of KEY) {
          visSum += f.lm[k]!.v;
          visN++;
        }
      }
      // Joints only, 4 decimals; no person = every landmark at v 0 (as the
      // app's replay records it).
      const lm: Landmark[] = [];
      for (let j = 0; j < LANDMARK_COUNT; j++) {
        const p = f?.lm[j];
        lm.push(
          !p || FACE.has(j)
            ? { x: 0, y: 0, v: 0 }
            : { x: r4(p.x), y: r4(p.y), v: r4(p.v) }
        );
      }
      frames.push({ t: Math.round(tm), lm });
    }
  } finally {
    det.close();
    URL.revokeObjectURL(src);
  }
  return {
    delegate: det.delegate,
    frames,
    withPerson,
    meanLuma: lumaN ? lumaSum / lumaN : 0,
    meanKeyVisibility: visN ? visSum / visN : null,
    wallMs: performance.now() - t0,
    ...(withStats ? { stats } : {}),
  };
};
