package com.margelo.nitro.nitroposeexercises

import android.os.SystemClock
import android.util.Log
import androidx.annotation.Keep
import com.facebook.proguard.annotations.DoNotStrip
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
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
  private var detector: PoseDetector? = null
  private var currentModel: PoseModel = PoseModel.FAST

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
    val poseDetector = synchronized(lock) { detector } ?: return null
    val nativeFrame = frame as? NativeFrame ?: return null
    val imageProxy = nativeFrame.image ?: return null
    val mediaImage = imageProxy.image ?: return null

    return try {
      val rotation = imageProxy.imageInfo.rotationDegrees
      val inputImage = InputImage.fromMediaImage(mediaImage, rotation)
      val rotated = rotation == 90 || rotation == 270
      val width = (if (rotated) mediaImage.height else mediaImage.width).toDouble()
      val height = (if (rotated) mediaImage.width else mediaImage.height).toDouble()

      // Synchronous on the frame thread: the ImageProxy is only valid until
      // VisionCamera disposes the frame after this call returns.
      val start = SystemClock.elapsedRealtimeNanos()
      val pose = Tasks.await(poseDetector.process(inputImage), TIMEOUT_MS, TimeUnit.MILLISECONDS)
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
        mirrored = frame.isMirrored,
        inferenceMs = inferenceMs,
      )
    } catch (e: Exception) {
      // Timeout or detector failure: skip this frame.
      Log.w(TAG, "detectPoseAndroid: ${e.message}")
      null
    }
  }

  companion object {
    private const val TAG = "NitroPoseExercises"
    private const val LANDMARK_COUNT = 33
    private const val TIMEOUT_MS = 200L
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
