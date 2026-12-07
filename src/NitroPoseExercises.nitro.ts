import { type HybridObject } from 'react-native-nitro-modules';

import { type Frame } from 'react-native-vision-camera';

/**
 * Native side of Gym for Everyone: pose detection only (docs/SPEC.md §5,
 * docs/adr/0003-ts-core-on-js-thread.md). Rep counting and form rules live in
 * the TypeScript core (packages/core); native returns landmarks in MediaPipe
 * order and nothing else. Camera frames never leave the device.
 */

/** One landmark in MediaPipe order, normalized to the upright image. */
interface NativeLandmark {
  /** 0..1 across the upright image; may be slightly outside when off-frame. */
  x: number;
  y: number;
  /** Relative depth (ML Kit); 0 when the detector has none. */
  z: number;
  /** Visibility / confidence 0..1; 0 = joint not detected. */
  v: number;
}

/** Result of one detection; the JS caller adds `t` and `src` (PoseFrame). */
interface NativePose {
  /** Always 33 entries (MediaPipe Pose order). */
  landmarks: NativeLandmark[];
  /** Upright image size in pixels (after rotation). */
  width: number;
  height: number;
  /** True when the preview shown to the user is mirrored (front camera). */
  mirrored: boolean;
  /** Time spent inside the detector, in milliseconds. */
  inferenceMs: number;
}

/**
 * Detector model (docs/adr/0006-pose-detector.md). Android: `fast` = ML Kit
 * base pose model, `accurate` = ML Kit accurate pose model, `mpLite` /
 * `mpFull` = MediaPipe Pose Landmarker with the lite / full model (camera in
 * LIVE_STREAM mode, replay in VIDEO mode; landmarks in the same 33-point
 * layout). iOS: Apple Vision has one model, every value behaves the same.
 */
type PoseModel = 'fast' | 'accurate' | 'mpLite' | 'mpFull';

/**
 * MediaPipe delegate (docs/adr/0006-pose-detector.md, R08). `gpu` falls back
 * to `cpu` when the GPU cannot be used on the phone; the delegate that runs
 * is reported by drainTimings().
 */
type MediaPipeDelegate = 'cpu' | 'gpu';

/**
 * How a YUV frame becomes MediaPipe's ARGB bitmap. `bulk` (R08): the planes
 * are copied to arrays first, then converted and rotated; `perPixel`: the R07
 * loop that reads the plane buffers pixel by pixel (kept to measure the
 * difference on real phones). Both give the same pixels.
 */
type ImageConverter = 'bulk' | 'perPixel';

/** Options for the MediaPipe models (mpLite, mpFull). */
interface MediaPipeOptions {
  delegate: MediaPipeDelegate;
  converter: ImageConverter;
}

/**
 * Where frames come from (docs/adr/0005-device-lab.md). `camera` = live
 * camera frames passed to detectPose*; `replay` = an MP4 decoded on the device
 * and passed through the same detector, used by the test build only.
 */
type FrameSourceKind = 'camera' | 'replay';

/** An opened replay video. */
interface ReplayInfo {
  path: string;
  durationMs: number;
  /** Upright size (after the video's rotation). */
  width: number;
  height: number;
  /** Rotation stored in the MP4 (0, 90, 180, 270). */
  rotation: number;
  /** Nominal frame rate from the container; 0 when unknown. */
  fps: number;
}

/** One decoded replay frame after detection. */
interface ReplayFrame {
  /** 0-based index of the decoded frame. */
  index: number;
  /** Presentation time in the video, milliseconds. */
  tMs: number;
  /** Time spent decoding this frame, milliseconds. */
  decodeMs: number;
  /**
   * Undefined when detection failed; every landmark v = 0 when no person was
   * found (MT-4).
   */
  pose?: NativePose;
}

interface NitroPoseExercises extends HybridObject<{
  ios: 'swift';
  android: 'kotlin';
}> {
  /** Creates (or re-creates) the detector. Safe to call again to switch model. */
  initialize(model: PoseModel): Promise<void>;
  /**
   * Models this build carries (docs/adr/0007-slim-apk.md). The default
   * Android APK has ML Kit fast only; a -PgfeDetectors=all build has every
   * ADR-0006 candidate. iOS: 'fast' (Apple Vision, the model is ignored).
   */
  availableModels(): PoseModel[];
  release(): void;
  isReady(): boolean;
  readonly model: PoseModel;

  /**
   * Runs the detector synchronously on a camera frame (call from a frame
   * processor worklet). Returns undefined when the detector failed, timed out
   * or is not ready. Android: when it ran but found no person, a pose whose
   * landmarks all have v = 0, so `inferenceMs` is still reported (MT-4). Android implements `detectPoseAndroid`, iOS
   * `detectPoseIOS`; the other one returns undefined.
   */
  detectPoseAndroid(frame: Frame): NativePose | undefined;
  /**
   * Android camera pipeline (R10, docs/adr/0006-pose-detector.md round 4).
   * `worker = false` ("hold", R05–R09): detectPoseAndroid runs the detector
   * on the calling thread and the frame stays held until it returns.
   * `worker = true`: detectPoseAndroid only converts the frame into one of
   * two buffers and hands it to a detector thread (a depth-1 slot, the newest
   * frame replaces one still waiting); the frame can be disposed right after
   * the call. It then returns the newest finished pose not returned before,
   * or undefined when there is none: in this mode undefined means "no new
   * result", and the frame time of the returned pose is
   * cameraPoseTimestampNs(). MediaPipe only; ML Kit always holds.
   * `fakeBusyMs` > 0 (device-lab measurement only) keeps the detector busy
   * that much longer after each detection, in either mode.
   */
  setCameraPipeline(worker: boolean, fakeBusyMs: number): void;
  /**
   * Frame timestamp (CameraX ImageInfo, ns) of the pose last returned by
   * detectPoseAndroid in worker mode; -1 when none. iOS: -1.
   */
  cameraPoseTimestampNs(): number;
  detectPoseIOS(frame: Frame): NativePose | undefined;

  /** The source the detector was last fed from. */
  readonly frameSource: FrameSourceKind;

  /**
   * Opens an MP4 for replay. Frames are decoded to YUV_420_888 images and go
   * through the same detection code as camera frames. Android only for now;
   * iOS rejects with "not supported".
   */
  openReplay(path: string): Promise<ReplayInfo>;
  /**
   * Decodes the next frame and runs the detector on it (off the JS thread).
   * Resolves undefined at the end of the video.
   */
  nextReplayFrame(): Promise<ReplayFrame | undefined>;
  /**
   * Decodes the next frame without running the detector (G6 frame-skip
   * replay, R10: frames a phone pipeline would drop). `pose` stays empty.
   * Resolves undefined at the end of the video.
   */
  skipReplayFrame(): Promise<ReplayFrame | undefined>;
  closeReplay(): void;

  /**
   * MediaPipe options used by the next initialize() (camera) and openReplay()
   * (replay). Default: cpu, bulk. Ignored by ML Kit and on iOS.
   */
  setMediaPipeOptions(options: MediaPipeOptions): void;
  /**
   * Time of each step of the detection path since the last call, as JSON
   * (R08, ADR-0006): {"camera"|"replay": {"delegate": "cpu"|"gpu"|null,
   * "fallback": string|null, "steps": {name: ms[]}}}. Steps of the MediaPipe
   * path: copy, yuv, rotate, bitmap, mpimage, infer, post; ML Kit: infer.
   * Numbers only. iOS returns "{}".
   */
  drainTimings(): string;
}

export type {
  NitroPoseExercises,
  NativeLandmark,
  NativePose,
  PoseModel,
  MediaPipeDelegate,
  ImageConverter,
  MediaPipeOptions,
  FrameSourceKind,
  ReplayInfo,
  ReplayFrame,
};
