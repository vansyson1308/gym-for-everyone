package com.margelo.nitro.nitroposeexercises

import android.media.Image
import android.os.SystemClock
import android.util.Log
import androidx.annotation.Keep
import com.facebook.proguard.annotations.DoNotStrip
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.pose.Pose
import com.google.mlkit.vision.pose.PoseDetection
import com.google.mlkit.vision.pose.PoseDetector
import com.google.mlkit.vision.pose.PoseLandmark
import com.google.mlkit.vision.pose.accurate.AccuratePoseDetectorOptions
import com.google.mlkit.vision.pose.defaults.PoseDetectorOptions
import com.margelo.nitro.camera.HybridFrameSpec
import com.margelo.nitro.camera.public.NativeFrame
import com.margelo.nitro.core.Promise
import java.util.concurrent.TimeUnit

/**
 * Pose detection only (docs/adr/0003-ts-core-on-js-thread.md): ML Kit runs on
 * the camera frame and the landmarks are returned in MediaPipe order. Rep
 * counting and form rules live in the TypeScript core (packages/core).
 * Frames are processed in memory and never stored or sent anywhere.
 */
@Keep
@DoNotStrip
class NitroPoseExercises : HybridNitroPoseExercisesSpec() {

  private val lock = Any()
  private val replayLock = Any()
  private var detector: PoseDetector? = null
  private var currentModel: PoseModel = PoseModel.FAST

  /**
   * The detection ML Kit is still running, if any. A new frame is never sent
   * while one is in flight (ML Kit: "throttle calls to the detector"), so
   * work cannot pile up inside the detector when it is slower than the
   * camera. Guarded by [lock].
   */
  private var inFlight: Task<Pose>? = null

  override val model: PoseModel
    get() = currentModel

  override fun initialize(model: PoseModel): Promise<Unit> {
    return Promise.async {
      synchronized(lock) {
        detector?.close()
        detector = when (model) {
          PoseModel.FAST -> PoseDetection.getClient(
            PoseDetectorOptions.Builder()
              .setDetectorMode(PoseDetectorOptions.STREAM_MODE)
              .build()
          )
          PoseModel.ACCURATE -> PoseDetection.getClient(
            AccuratePoseDetectorOptions.Builder()
              .setDetectorMode(AccuratePoseDetectorOptions.STREAM_MODE)
              .build()
          )
        }
        currentModel = model
      }
    }
  }

  override fun release() {
    synchronized(lock) {
      detector?.close()
      detector = null
    }
  }

  override fun isReady(): Boolean = synchronized(lock) { detector != null }

  override fun detectPoseIOS(frame: HybridFrameSpec): NativePose? = null

  override fun detectPoseAndroid(frame: HybridFrameSpec): NativePose? {
    val nativeFrame = frame as? NativeFrame ?: return null
    val imageProxy = nativeFrame.image ?: return null
    val mediaImage = imageProxy.image ?: return null
    synchronized(lock) { source = FrameSourceKind.CAMERA }
    return detectImage(
      mediaImage,
      imageProxy.imageInfo.rotationDegrees,
      frame.isMirrored,
      TIMEOUT_MS,
    )
  }

  /**
   * The one detection path for every frame source (docs/adr/0005-device-lab.md):
   * a YUV_420_888 [Image] goes to the same ML Kit PoseDetector. Camera frames
   * and decoded replay frames both arrive here. Camera frames use
   * InputImage.fromMediaImage. A decoded frame whose rows are padded (row
   * stride ≠ width, e.g. 810 px wide video) makes ML Kit fail with "Internal
   * error", so replay passes `packNv21 = true` for those and the pixels are
   * copied into a packed NV21 buffer (InputImage.fromByteArray).
   */
  private fun detectImage(
    mediaImage: Image,
    rotation: Int,
    mirrored: Boolean,
    timeoutMs: Long,
    packNv21: Boolean = false,
  ): NativePose? {
    val poseDetector = synchronized(lock) { detector } ?: return null
    return try {
      val crop = mediaImage.cropRect
      // Packed size: the crop rounded down to even (4:2:0), as in toNv21.
      val packedW = crop.width() and 1.inv()
      val packedH = crop.height() and 1.inv()
      val inputImage = if (packNv21) {
        InputImage.fromByteArray(
          YuvPacking.toNv21(mediaImage),
          packedW,
          packedH,
          rotation,
          InputImage.IMAGE_FORMAT_NV21,
        )
      } else {
        InputImage.fromMediaImage(mediaImage, rotation)
      }
      val srcW = if (packNv21) packedW else mediaImage.width
      val srcH = if (packNv21) packedH else mediaImage.height
      val rotated = rotation == 90 || rotation == 270
      val width = (if (rotated) srcH else srcW).toDouble()
      val height = (if (rotated) srcW else srcH).toDouble()

      // Synchronous on the calling thread: the Image is only valid until the
      // caller releases it after this returns. If the previous detection is
      // still running (it outlived its timeout), skip this frame instead of
      // queueing another one behind it.
      val task = synchronized(lock) {
        val busy = inFlight
        if (busy != null && !busy.isComplete) {
          skippedBusy++
          return null
        }
        poseDetector.process(inputImage).also { inFlight = it }
      }
      val start = SystemClock.elapsedRealtimeNanos()
      val pose = Tasks.await(task, timeoutMs, TimeUnit.MILLISECONDS)
      val inferenceMs = (SystemClock.elapsedRealtimeNanos() - start) / 1_000_000.0

      val detected = pose.allPoseLandmarks
      if (detected.isEmpty()) return null

      val landmarks = Array(LANDMARK_COUNT) { EMPTY }
      for (lm in detected) {
        val index = MLKIT_TO_MEDIAPIPE[lm.landmarkType] ?: continue
        // Not clamped: joints slightly outside the image keep their position,
        // and the TS core decides using visibility (v).
        landmarks[index] = NativeLandmark(
          x = lm.position3D.x / width,
          y = lm.position3D.y / height,
          z = lm.position3D.z.toDouble(),
          v = lm.inFrameLikelihood.toDouble(),
        )
      }
      NativePose(
        landmarks = landmarks,
        width = width,
        height = height,
        mirrored = mirrored,
        inferenceMs = inferenceMs,
      )
    } catch (e: Exception) {
      // Timeout or detector failure: skip this frame. Rate-limited so a slow
      // phone does not flood logcat.
      val now = SystemClock.elapsedRealtime()
      if (now - lastWarnMs > 5_000) {
        lastWarnMs = now
        Log.w(TAG, "detectImage: ${e.javaClass.simpleName}: ${e.message} (busy skips: $skippedBusy)")
      }
      null
    }
  }

  private var skippedBusy = 0L
  @Volatile private var lastWarnMs = 0L

  // ---- Replay (test build only; docs/adr/0005-device-lab.md, MT-3) ----

  private var source: FrameSourceKind = FrameSourceKind.CAMERA
  private var replay: ReplayDecoder? = null

  override val frameSource: FrameSourceKind
    get() = synchronized(lock) { source }

  override fun openReplay(path: String): Promise<ReplayInfo> {
    return Promise.async {
      synchronized(replayLock) {
        replay?.close()
        val decoder = ReplayDecoder(path)
        replay = decoder
        synchronized(lock) { source = FrameSourceKind.REPLAY }
        decoder.info
      }
    }
  }

  override fun nextReplayFrame(): Promise<ReplayFrame?> {
    return Promise.async {
      synchronized(replayLock) {
        val decoder = replay ?: return@async null
        val decoded = decoder.next() ?: return@async null
        try {
          val pose = detectImage(
            decoded.image,
            decoder.rotation,
            false,
            REPLAY_TIMEOUT_MS,
            packNv21 = YuvPacking.isPadded(decoded.image),
          )
          ReplayFrame(
            index = decoded.index.toDouble(),
            tMs = decoded.ptsUs / 1000.0,
            decodeMs = decoded.decodeMs,
            pose = pose,
          )
        } finally {
          decoder.release(decoded)
        }
      }
    }
  }

  override fun closeReplay() {
    synchronized(replayLock) {
      replay?.close()
      replay = null
    }
  }

  companion object {
    private const val TAG = "NitroPoseExercises"
    private const val LANDMARK_COUNT = 33
    /**
     * Upper bound for one camera detection. The async runner drops camera
     * frames while it waits, so a long wait never blocks the camera; a short
     * one (200 ms before R05) abandoned detections that were still using the
     * frame's Image after it was released.
     */
    private const val TIMEOUT_MS = 1_000L
    /** Replay is offline: wait for slow detections instead of dropping them. */
    private const val REPLAY_TIMEOUT_MS = 10_000L
    private val EMPTY = NativeLandmark(x = 0.0, y = 0.0, z = 0.0, v = 0.0)

    /** ML Kit landmark type → MediaPipe Pose index (same 33-point layout). */
    private val MLKIT_TO_MEDIAPIPE = mapOf(
      PoseLandmark.NOSE to 0,
      PoseLandmark.LEFT_EYE_INNER to 1,
      PoseLandmark.LEFT_EYE to 2,
      PoseLandmark.LEFT_EYE_OUTER to 3,
      PoseLandmark.RIGHT_EYE_INNER to 4,
      PoseLandmark.RIGHT_EYE to 5,
      PoseLandmark.RIGHT_EYE_OUTER to 6,
      PoseLandmark.LEFT_EAR to 7,
      PoseLandmark.RIGHT_EAR to 8,
      PoseLandmark.LEFT_MOUTH to 9,
      PoseLandmark.RIGHT_MOUTH to 10,
      PoseLandmark.LEFT_SHOULDER to 11,
      PoseLandmark.RIGHT_SHOULDER to 12,
      PoseLandmark.LEFT_ELBOW to 13,
      PoseLandmark.RIGHT_ELBOW to 14,
      PoseLandmark.LEFT_WRIST to 15,
      PoseLandmark.RIGHT_WRIST to 16,
      PoseLandmark.LEFT_PINKY to 17,
      PoseLandmark.RIGHT_PINKY to 18,
      PoseLandmark.LEFT_INDEX to 19,
      PoseLandmark.RIGHT_INDEX to 20,
      PoseLandmark.LEFT_THUMB to 21,
      PoseLandmark.RIGHT_THUMB to 22,
      PoseLandmark.LEFT_HIP to 23,
      PoseLandmark.RIGHT_HIP to 24,
      PoseLandmark.LEFT_KNEE to 25,
      PoseLandmark.RIGHT_KNEE to 26,
      PoseLandmark.LEFT_ANKLE to 27,
      PoseLandmark.RIGHT_ANKLE to 28,
      PoseLandmark.LEFT_HEEL to 29,
      PoseLandmark.RIGHT_HEEL to 30,
      PoseLandmark.LEFT_FOOT_INDEX to 31,
      PoseLandmark.RIGHT_FOOT_INDEX to 32,
    )
  }
}
