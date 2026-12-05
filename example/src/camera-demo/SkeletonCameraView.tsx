/**
 * Camera + skeleton overlay. Threading (docs/adr/0003-ts-core-on-js-thread.md):
 *
 *   camera frame ─▶ frame processor worklet ─▶ async runner: native detector
 *        │                                        │
 *        │ (busy → frame dropped, camera fps       ├─▶ shared value → Skia skeleton
 *        │  is never blocked)                      └─▶ JS thread (≤ 30 Hz, one in
 *                                                       flight): TS core engine
 *
 * Frames stay in memory on the device; only landmark numbers leave the worklet.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import {
  Camera,
  CommonResolutions,
  useAsyncRunner,
  useFrameOutput,
  type CameraDevice,
  type CameraSessionConfig,
} from 'react-native-vision-camera';
import { Canvas, Picture, Skia } from '@shopify/react-native-skia';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  nitroPoseExercises,
  type NativeLandmark,
  type NativePose,
} from 'react-native-nitro-pose-exercises';

/** What the JS thread receives for each processed frame. */
export type DetectionResult = {
  pose: NativePose | null;
  /** Date.now() when the frame reached the frame processor. */
  tFrame: number;
  /** Date.now() when the detector returned. */
  tDetected: number;
  /** Detector runs since mount (for detection fps). */
  detections: number;
  /** Frames that reached the frame processor since mount. */
  frames: number;
  /** Frames dropped because the detector was still busy, since mount. */
  dropped: number;
  /** Analysis frame format, e.g. "480x640 yuv-420-8-bit-video". */
  format: string;
};

/**
 * Analysis frames for pose detection (docs/adr/0005-device-lab.md, MT-1).
 * ML Kit asks for at least 480x360 for pose and recommends small inputs and
 * dropping frames while the detector runs; 640x480 (4:3, VGA) is enough for
 * a full body 2–3 m away. The preview keeps its own resolution.
 */
export const ANALYSIS_RESOLUTION = CommonResolutions.VGA_4_3;
/** Camera frame rate requested from the session. */
export const CAMERA_FPS = 30;

/**
 * At most one result in flight to JS, and no more often than this. While JS
 * is busy, results are not queued: the newest one is sent once JS is free.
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
}

export function SkeletonCameraView({
  device,
  isActive,
  cameraPosition = 'front',
  postureOk,
  onDetection,
  onSessionConfig,
}: SkeletonCameraViewProps) {
  const asyncRunner = useAsyncRunner();

  const landmarksShared = useSharedValue<NativeLandmark[] | null>(null);
  const canvasSize = useSharedValue({ width: 0, height: 0 });
  const postureShared = useSharedValue(postureOk);
  const jsBusy = useSharedValue(false);
  const lastSent = useSharedValue(0);
  const detections = useSharedValue(0);
  const frames = useSharedValue(0);
  const dropped = useSharedValue(0);
  const format = useSharedValue('');

  useEffect(() => {
    postureShared.value = postureOk;
  }, [postureOk, postureShared]);

  const handlerRef = useRef(onDetection);
  handlerRef.current = onDetection;

  const deliver = useCallback(
    (result: DetectionResult) => {
      try {
        handlerRef.current(result);
      } finally {
        jsBusy.value = false;
      }
    },
    [jsBusy]
  );

  const frameOutput = useFrameOutput({
    targetResolution: ANALYSIS_RESOLUTION,
    pixelFormat: 'yuv',
    dropFramesWhileBusy: true,
    onFrame(frame) {
      'worklet';
      const tFrame = Date.now();
      frames.value = frames.value + 1;
      if (format.value === '') {
        format.value = `${frame.width}x${frame.height} ${frame.pixelFormat}`;
      }
      const accepted = asyncRunner.runAsync(() => {
        'worklet';
        try {
          const pose =
            Platform.OS === 'ios'
              ? nitroPoseExercises.detectPoseIOS(frame)
              : nitroPoseExercises.detectPoseAndroid(frame);
          const tDetected = Date.now();
          detections.value = detections.value + 1;

          // Drawing only: light visibility-weighted smoothing. The TS core
          // applies its own One Euro filter to the raw landmarks.
          if (!pose) {
            landmarksShared.value = null;
          } else {
            const prev = landmarksShared.value;
            landmarksShared.value = pose.landmarks.map((lm, i) => {
              const p = prev?.[i];
              if (!p || p.v === 0) return lm;
              const a = Math.max(0.3, Math.min(0.8, lm.v));
              return {
                x: p.x + (lm.x - p.x) * a,
                y: p.y + (lm.y - p.y) * a,
                z: lm.z,
                v: lm.v,
              };
            });
          }

          if (!jsBusy.value && tFrame - lastSent.value >= MIN_JS_INTERVAL_MS) {
            jsBusy.value = true;
            lastSent.value = tFrame;
            scheduleOnRN(deliver, {
              pose: pose ?? null,
              tFrame,
              tDetected,
              detections: detections.value,
              frames: frames.value,
              dropped: dropped.value,
              format: format.value,
            });
          }
        } catch {
          // Never crash the worklet runtime; the frame is simply skipped.
        } finally {
          frame.dispose();
        }
      });
      if (!accepted) {
        dropped.value = dropped.value + 1;
        frame.dispose();
      }
    },
  });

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
