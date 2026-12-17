/**
 * MediaPipe Pose Landmarker (Tasks Vision web, Apache-2.0) with the app's
 * model: https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js
 * Model and wasm come from the page's own origin; the model's sha256 is
 * checked before use. GPU first, CPU if the GPU delegate fails.
 */
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import {
  DETAILED_FACE_LANDMARKS,
  LANDMARK_COUNT,
  type PoseFrame,
} from '@gfe/core';
import {
  chooseDelegate,
  isSoftwareRenderer,
  median,
  webglRenderer,
  type DelegateBench,
  type DelegateChoice,
} from './delegate';
import { MODEL_PATH, MODEL_SHA256, WASM_PATH, sha256Hex } from './model';

export type Delegate = 'GPU' | 'CPU';

export type Detector = {
  landmarker: PoseLandmarker;
  delegate: Delegate;
  /** Detect on a video frame at `t` ms (monotonic). */
  detect: (
    video: HTMLVideoElement | HTMLCanvasElement,
    t: number
  ) => PoseFrame | null;
  close: () => void;
};

const FACE = new Set(DETAILED_FACE_LANDMARKS);

export async function loadModel(): Promise<Uint8Array> {
  const r = await fetch(MODEL_PATH);
  if (!r.ok) throw new Error(`model: HTTP ${r.status}`);
  const buf = await r.arrayBuffer();
  const got = await sha256Hex(buf);
  if (got !== MODEL_SHA256)
    throw new Error(`model sha256 ${got} ≠ ${MODEL_SHA256}`);
  return new Uint8Array(buf);
}

export async function createDetector(
  prefer: Delegate = 'GPU',
  model?: Uint8Array
): Promise<Detector> {
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
  const buffer = model ?? (await loadModel());
  const order: Delegate[] = prefer === 'GPU' ? ['GPU', 'CPU'] : ['CPU'];
  let lastError: unknown = null;
  for (const delegate of order) {
    try {
      const landmarker = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: buffer, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
      });
      return {
        landmarker,
        delegate,
        detect: (src, t) => {
          const w =
            src instanceof HTMLVideoElement ? src.videoWidth : src.width;
          const h =
            src instanceof HTMLVideoElement ? src.videoHeight : src.height;
          const r = landmarker.detectForVideo(src, t);
          const pose = r.landmarks[0];
          if (!pose || pose.length < LANDMARK_COUNT) return null;
          return {
            t,
            // Joints only: detailed face points are dropped (rule 4).
            lm: pose.map((p, i) =>
              FACE.has(i)
                ? { x: 0, y: 0, v: 0 }
                : { x: p.x, y: p.y, z: p.z, v: p.visibility ?? 0 }
            ),
            src: 'mediapipe',
            width: w,
            height: h,
            mirrored: false,
          };
        },
        close: () => landmarker.close(),
      };
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/** Mean luma (BT.601) of a source, from a 64×36 sample. */
export function sampleLuma(
  src: HTMLVideoElement | HTMLCanvasElement,
  canvas: HTMLCanvasElement
): number {
  canvas.width = 64;
  canvas.height = 36;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, 64, 36);
  const d = ctx.getImageData(0, 0, 64, 36).data;
  let s = 0;
  for (let i = 0; i < d.length; i += 4)
    s += 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
  return s / (d.length / 4);
}

export type AutoDetector = {
  detector: Detector;
  bench: DelegateBench;
  choice: DelegateChoice;
};

const BENCH_WARMUP = 2;
const BENCH_FRAMES = 8;

/** Median ms per detection on `src` (the first frames warm up). */
function bench(det: Detector, src: HTMLVideoElement | HTMLCanvasElement) {
  const times: number[] = [];
  for (let i = 0; i < BENCH_WARMUP + BENCH_FRAMES; i++) {
    const t0 = performance.now();
    det.detect(src, t0);
    if (i >= BENCH_WARMUP) times.push(performance.now() - t0);
  }
  return median(times);
}

/**
 * Picks the delegate on this device (R13 MS-11 e): times a few frames of
 * the live source on the GPU and on the CPU, keeps the faster, and never a
 * software GPU. The model is fetched and checked once.
 */
export async function createAutoDetector(
  src: HTMLVideoElement | HTMLCanvasElement
): Promise<AutoDetector> {
  const model = await loadModel();
  const renderer = webglRenderer();
  const tryGpu = renderer !== null && !isSoftwareRenderer(renderer);
  let gpu: Detector | null = null;
  let gpuMs: number | null = null;
  if (tryGpu) {
    try {
      gpu = await createDetector('GPU', model);
      if (gpu.delegate === 'GPU') gpuMs = bench(gpu, src);
      else {
        gpu.close();
        gpu = null;
      }
    } catch {
      gpu = null;
    }
  }
  let cpu: Detector | null = null;
  let cpuMs: number | null = null;
  try {
    cpu = await createDetector('CPU', model);
    cpuMs = bench(cpu, src);
  } catch {
    cpu = null;
  }
  const b: DelegateBench = { renderer, gpuMs, cpuMs };
  const choice = chooseDelegate(b);
  const keep = choice.delegate === 'GPU' ? gpu : cpu;
  const drop = choice.delegate === 'GPU' ? cpu : gpu;
  drop?.close();
  if (!keep) throw new Error('no pose detector could start');
  return { detector: keep, bench: b, choice };
}
