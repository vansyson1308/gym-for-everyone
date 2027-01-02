/**
 * Camera + skeleton overlay. Threading (docs/adr/0003-ts-core-on-js-thread.md,
 * docs/adr/0005-device-lab.md):
 *
 *   camera frame ─▶ frame processor worklet ─▶ async runner: native detector
 *        │                                        │
 *        │ (busy → frame dropped, camera fps       └─▶ "latest result" mailbox
 *        │  is never blocked)                          (string synchronizable)
 *                                                          │
 *   JS thread, once per display frame: read the mailbox ◀──┘
 *        ├─▶ TS core engine (newest result only, nothing queues up)
 *        └─▶ shared value → Skia skeleton
 *
 * The async-runner runtime only writes plain strings and numbers into
 * synchronizables. R05 device-smoke showed that calling back into JS from that
 * runtime (scheduleOnRN) failed on every frame with "TypeError: Object is not
 * a function", so no result ever reached the TS core.
 *
 * Frames stay in memory on the device; only landmark numbers leave the worklet.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import {
  Camera,
  CommonResolutions,
  type CameraDevice,
  type CameraSessionConfig,
  type Frame,
  type FrameOutputOptions,
} from 'react-native-vision-camera';
import { Canvas, Picture, Skia } from '@shopify/react-native-skia';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';
import { createSynchronizable } from 'react-native-worklets';
import {
  gfeDevice,
  nitroPoseExercises,
  type NativeLandmark,
} from 'react-native-nitro-pose-exercises';
import { frameTimestampMs, pickSensorClock, sensorAgeMs } from './sensorTime';
import {
  parseMailbox,
  smoothForDrawing,
  type DetectionResult,
} from './mailbox';
import { cameraRuntimes } from './cameraRuntimes';
import { attachOnFrame } from './runtimeKeeper';

export type { DetectionResult };

/**
 * Analysis frames for pose detection (docs/adr/0005-device-lab.md, MT-1).
 * ML Kit asks for at least 480x360 for pose and recommends small inputs and
 * dropping frames while the detector runs; 640x480 (4:3, VGA) is enough for
 * a full body 2–3 m away. The preview keeps its own resolution.
 */
export const ANALYSIS_RESOLUTION = CommonResolutions.VGA_4_3;
/**
 * The analysis output, with VisionCamera's useFrameOutput() defaults for
 * everything the app does not set. R32: one output (and one worklet runtime
 * on its thread) for the whole process, see runtimeKeeper.ts.
 */
export const FRAME_OUTPUT_OPTIONS: FrameOutputOptions = {
  targetResolution: ANALYSIS_RESOLUTION,
  pixelFormat: 'yuv',
  dropFramesWhileBusy: true,
  enableCameraMatrixDelivery: false,
  enablePhysicalBufferRotation: false,
  enablePreviewSizedOutputBuffers: false,
  allowDeferredStart: true,
};
/** Camera frame rate requested from the session. */
export const CAMERA_FPS = 30;

/**
 * The mailbox is written at most this often. JS reads only the newest result:
 * while JS is busy, older results are overwritten, never queued.
 */
const MIN_JS_INTERVAL_MS = 33;

const SKELETON_CONNECTIONS: [number, number][] = [
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [27, 29],
  [27, 31],
  [28, 30],
  [28, 32],
];

const KEY_LANDMARKS = new Set([11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]);
const FEET_LANDMARKS = new Set([27, 28, 29, 30, 31, 32]);
const FEET_VIS_THRESHOLD = 0.5;
const VIS_THRESHOLD = 0.3;

interface SkeletonCameraViewProps {
  device: CameraDevice;
  isActive: boolean;
  cameraPosition?: 'front' | 'back';
  /** True when the TS core says the person is in the starting posture. */
  postureOk: boolean;
  onDetection: (result: DetectionResult) => void;
  onSessionConfig?: (config: CameraSessionConfig) => void;
  /** Filled with a function that reads the pipeline counters. */
  countersRef?: React.MutableRefObject<(() => PipelineCounters) | null>;
  /**
   * Android camera pipeline (R10, `setCameraPipeline`): worker mode by
   * default; `hold` and `fakeBusyMs` only for the device-lab measurement.
   */
  pipeline?: CameraPipeline;
}

/** Android camera pipeline settings (R10 Part C). */
export type CameraPipeline = { worker: boolean; fakeBusyMs: number };
export const DEFAULT_PIPELINE: CameraPipeline = { worker: true, fakeBusyMs: 0 };

/** Frame-pipeline counters, readable from JS at any time (MT-4/MT-6). */
export type PipelineCounters = {
  frames: number;
  dropped: number;
  detections: number;
  /** Errors thrown inside the worklets (would otherwise be silent). */
  errors: number;
  lastError: string;
  format: string;
  /**
   * R10 Part C: gaps between the sensor timestamps of consecutive frames
   * reaching the frame processor: how many, their sum (ms), and how many
   * exceeded 50 ms (1.5 frame intervals at 30 fps).
   */
  gapN: number;
  gapSum: number;
  gapOver50: number;
};

export function SkeletonCameraView({
  device,
  isActive,
  cameraPosition = 'front',
  postureOk,
  onDetection,
  onSessionConfig,
  countersRef,
  pipeline = DEFAULT_PIPELINE,
}: SkeletonCameraViewProps) {
  // R32: kept for the whole process (never destroyed, so worklets 0.9.3
  // never sees a new runtime at a dead one's address; runtimeKeeper.ts).
  const asyncRunner = cameraRuntimes.asyncRunner();
  const { output: frameOutput, runtime: frameRuntime } =
    cameraRuntimes.frameOutput(FRAME_OUTPUT_OPTIONS);
  // Read inside the worklets; the native module is set before the camera
  // starts (effects run before the first frame is delivered).
  const worker = Platform.OS === 'android' && pipeline.worker;
  const fakeBusyMs = pipeline.fakeBusyMs;
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    try {
      nitroPoseExercises.setCameraPipeline(worker, fakeBusyMs);
    } catch {}
  }, [worker, fakeBusyMs]);

  const landmarksShared = useSharedValue<NativeLandmark[] | null>(null);
  const canvasSize = useSharedValue({ width: 0, height: 0 });
  const postureShared = useSharedValue(postureOk);

  // State shared between the frame-processor runtime, the async-runner
  // runtime and JS. Synchronizables (react-native-worklets) are made for
  // exactly that; VisionCamera's own AsyncRunner uses one for "busy".
  const sync = useMemo(
    () => ({
      /** JSON of the newest DetectionResult (with seq), '' before the first. */
      latest: createSynchronizable(''),
      lastSent: createSynchronizable(0),
      frames: createSynchronizable(0),
      dropped: createSynchronizable(0),
      detections: createSynchronizable(0),
      errors: createSynchronizable(0),
      lastError: createSynchronizable(''),
      format: createSynchronizable(''),
      /** R10 Part C: sensor time of the previous frame and gap stats. */
      lastSensor: createSynchronizable(0),
      gapN: createSynchronizable(0),
      gapSum: createSynchronizable(0),
      gapOver50: createSynchronizable(0),
    }),
    []
  );

  useEffect(() => {
    postureShared.value = postureOk;
  }, [postureOk, postureShared]);

  // Lets the screen poll the counters once a second, even if no result
  // ever reaches JS.
  useEffect(() => {
    if (!countersRef) return;
    countersRef.current = () => ({
      frames: sync.frames.getDirty(),
      dropped: sync.dropped.getDirty(),
      detections: sync.detections.getDirty(),
      errors: sync.errors.getDirty(),
      lastError: sync.lastError.getDirty(),
      format: sync.format.getDirty(),
      gapN: sync.gapN.getDirty(),
      gapSum: sync.gapSum.getDirty(),
      gapOver50: sync.gapOver50.getDirty(),
    });
    return () => {
      countersRef.current = null;
    };
  }, [countersRef, sync]);

  const handlerRef = useRef(onDetection);
  handlerRef.current = onDetection;

  // JS side of the mailbox: once per display frame, take the newest result.
  const deliver = useCallback(
    (raw: string) => {
      const result = parseMailbox(raw);
      landmarksShared.value = smoothForDrawing(
        landmarksShared.value,
        result.pose
      );
      handlerRef.current(result);
    },
    [landmarksShared]
  );

  useEffect(() => {
    if (!isActive) return;
    let lastRaw = '';
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const raw = sync.latest.getDirty();
      if (raw === '' || raw === lastRaw) return;
      lastRaw = raw;
      try {
        deliver(raw);
      } catch (e) {
        sync.errors.setBlocking(sync.errors.getDirty() + 1);
        sync.lastError.setBlocking(`deliver: ${String(e)}`.slice(0, 300));
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isActive, sync, deliver]);

  // R32: one closure per mount (and per pipeline change), not per render:
  // each new closure is serialized and installed on the camera thread.
  const onFrame = useMemo(
    () => (frame: Frame) => {
      'worklet';
      const tFrame = Date.now();
      // R09: the engine's time is the frame's own sensor time, not when the
      // worklet happened to run (camera fps and jitter as the sensor saw
      // them). Its clock is found by comparing with "now" on each candidate.
      const tSensor = frameTimestampMs(frame.timestamp, Platform.OS);
      let sensorClock: 'monotonic' | 'realtime' | null = null;
      let arriveMs: number | null = null;
      try {
        const clocks = gfeDevice.sensorClocksMs();
        sensorClock = pickSensorClock(tSensor, clocks);
        arriveMs = sensorAgeMs(tSensor, sensorClock, clocks);
      } catch {
        sensorClock = null;
      }
      sync.frames.setBlocking(sync.frames.getDirty() + 1);
      if (Number.isFinite(tSensor)) {
        const prev = sync.lastSensor.getDirty();
        if (prev > 0 && tSensor > prev) {
          const gap = tSensor - prev;
          sync.gapN.setBlocking(sync.gapN.getDirty() + 1);
          sync.gapSum.setBlocking(sync.gapSum.getDirty() + gap);
          if (gap > 50)
            sync.gapOver50.setBlocking(sync.gapOver50.getDirty() + 1);
        }
        sync.lastSensor.setBlocking(tSensor);
      }
      if (sync.format.getDirty() === '') {
        sync.format.setBlocking(
          `${frame.width}x${frame.height} ${frame.pixelFormat}`
        );
      }
      let accepted = false;
      try {
        accepted = asyncRunner.runAsync(() => {
          'worklet';
          let stage = 'detect';
          const tStart = Date.now();
          // R10: never touch the frame after dispose(), not even isValid:
          // VisionCamera's getters on a disposed frame dereference a released
          // native pointer (SIGSEGV in async-runner, device-smoke on ce07bc7).
          let released = false;
          try {
            const pose =
              Platform.OS === 'ios'
                ? nitroPoseExercises.detectPoseIOS(frame)
                : nitroPoseExercises.detectPoseAndroid(frame);
            const tDetected = Date.now();
            // Worker mode (R10): the frame is no longer needed, and the pose
            // (if any) belongs to an earlier frame, whose time the native
            // module keeps. No pose = no new result yet (not "no person").
            let tPose = tSensor;
            if (worker) {
              stage = 'release';
              released = true;
              frame.dispose();
              if (pose === undefined) return;
              // Android ns → ms inline (frameTimestampMs for Android): this
              // nested worklet runs on the async runner's runtime, and an
              // imported worklet captured here arrives there as a plain
              // object ("Object is not a function", device-smoke 3a5abd4).
              stage = 'poseTime';
              const ns = nitroPoseExercises.cameraPoseTimestampNs();
              tPose = ns > 0 ? ns / 1e6 : Number.NaN;
            }
            stage = 'count';
            const detections = sync.detections.getDirty() + 1;
            sync.detections.setBlocking(detections);

            if (tFrame - sync.lastSent.getDirty() >= MIN_JS_INTERVAL_MS) {
              stage = 'mailbox';
              sync.lastSent.setBlocking(tFrame);
              sync.latest.setBlocking(
                JSON.stringify({
                  seq: detections,
                  pose: pose ?? null,
                  tFrame,
                  tSensor: Number.isFinite(tPose) ? tPose : null,
                  sensorClock,
                  tDetected,
                  arriveMs,
                  tStart,
                  detections,
                  frames: sync.frames.getDirty(),
                  dropped: sync.dropped.getDirty(),
                  format: sync.format.getDirty(),
                })
              );
            }
          } catch (e) {
            // Never crash the worklet runtime, but never hide the error.
            sync.errors.setBlocking(sync.errors.getDirty() + 1);
            sync.lastError.setBlocking(`${stage}: ${String(e)}`.slice(0, 300));
          } finally {
            // Hold mode (and a worker-mode error before the early release)
            // releases here, exactly once.
            if (!released) frame.dispose();
          }
        });
      } catch (e) {
        // runAsync itself can throw; the frame must still be released or the
        // camera runs out of buffers.
        sync.errors.setBlocking(sync.errors.getDirty() + 1);
        sync.lastError.setBlocking(`runAsync: ${String(e)}`.slice(0, 300));
      }
      if (!accepted) {
        sync.dropped.setBlocking(sync.dropped.getDirty() + 1);
        frame.dispose();
      }
    },
    [sync, asyncRunner, worker]
  );

  // Installed on the kept output; removed before the view goes away, so
  // the camera thread never runs an unmounted view's closure.
  useEffect(
    () => attachOnFrame(frameRuntime, frameOutput, onFrame),
    [frameRuntime, frameOutput, onFrame]
  );

  const paints = useMemo(() => {
    const make = (color: string, style: 0 | 1, strokeWidth?: number) => {
      const p = Skia.Paint();
      p.setColor(Skia.Color(color));
      p.setStyle(style);
      if (strokeWidth) p.setStrokeWidth(strokeWidth);
      p.setAntiAlias(true);
      return p;
    };
    return {
      boneOk: make('#00E676', 1, 4),
      jointOk: make('#00E676', 0),
      keyOk: make('#00FFFF', 0),
      boneOff: make('#FF9800', 1, 4),
      jointOff: make('#FF9800', 0),
      keyOff: make('#FFB74D', 0),
    };
  }, []);

  const recorder = useMemo(() => Skia.PictureRecorder(), []);

  const picture = useDerivedValue(() => {
    'worklet';
    const { width: sw, height: sh } = canvasSize.value;
    const lms = landmarksShared.value;
    const ok = postureShared.value;
    const bone = ok ? paints.boneOk : paints.boneOff;
    const joint = ok ? paints.jointOk : paints.jointOff;
    const key = ok ? paints.keyOk : paints.keyOff;

    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, sw, sh));
    if (!lms || sw === 0) return recorder.finishRecordingAsPicture();

    // The front camera preview is mirrored; landmarks are not.
    const toScreen = (x: number, y: number) => ({
      x: cameraPosition === 'front' ? (1 - x) * sw : x * sw,
      y: y * sh,
    });
    const seen = (i: number) => {
      const lm = lms[i];
      if (!lm) return false;
      return (
        lm.v >= (FEET_LANDMARKS.has(i) ? FEET_VIS_THRESHOLD : VIS_THRESHOLD)
      );
    };

    const path = Skia.Path.Make();
    for (const [a, b] of SKELETON_CONNECTIONS) {
      if (!seen(a) || !seen(b)) continue;
      const pa = toScreen(lms[a]!.x, lms[a]!.y);
      const pb = toScreen(lms[b]!.x, lms[b]!.y);
      path.moveTo(pa.x, pa.y);
      path.lineTo(pb.x, pb.y);
    }
    canvas.drawPath(path, bone);

    // Joints only from the shoulders down: no face points are drawn.
    for (let i = 11; i < lms.length; i++) {
      if (!seen(i)) continue;
      const p = toScreen(lms[i]!.x, lms[i]!.y);
      canvas.drawCircle(
        p.x,
        p.y,
        KEY_LANDMARKS.has(i) ? 8 : 5,
        KEY_LANDMARKS.has(i) ? key : joint
      );
    }
    return recorder.finishRecordingAsPicture();
  });

  return (
    <View style={StyleSheet.absoluteFill}>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={isActive}
        outputs={[frameOutput]}
        constraints={[{ fps: CAMERA_FPS }, { binned: true }]}
        onSessionConfigSelected={onSessionConfig}
      />
      <Canvas
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        onSize={canvasSize}
      >
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}
