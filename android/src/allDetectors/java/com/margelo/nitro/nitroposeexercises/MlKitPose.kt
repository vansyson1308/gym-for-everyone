package com.margelo.nitro.nitroposeexercises

import android.media.Image
import android.os.SystemClock
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.pose.Pose
import com.google.mlkit.vision.pose.PoseDetection
import com.google.mlkit.vision.pose.PoseDetector
import com.google.mlkit.vision.pose.PoseLandmark
import com.google.mlkit.vision.pose.accurate.AccuratePoseDetectorOptions
import com.google.mlkit.vision.pose.defaults.PoseDetectorOptions
import java.io.Closeable
import java.util.concurrent.TimeUnit

/**
 * ML Kit Pose Detection, fast or accurate model (ADR-0006 candidates `mlkit`
 * and `mlkit-accurate`). Out of the detector chain since ADR-0006 round 3/4:
 * only in the -PgfeDetectors=all build (docs/adr/0007-slim-apk.md), kept to
 * measure it again. Landmarks are returned in MediaPipe order.
 */
internal class MlKitPose(val model: PoseModel) : Closeable {

  private val detector: PoseDetector = when (model) {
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
    PoseModel.MPLITE, PoseModel.MPFULL ->
      throw IllegalArgumentException("not an ML Kit model: $model")
  }

  private val lock = Any()

  /**
   * The detection ML Kit is still running, if any. A new frame is never sent
   * while one is in flight (ML Kit: "throttle calls to the detector"), so
   * work cannot pile up inside the detector when it is slower than the
   * camera. Guarded by [lock].
   */
  private var inFlight: Task<Pose>? = null

  /**
   * Detects on a YUV_420_888 [image], synchronously on the calling thread:
   * the Image is only valid until the caller releases it after this
   * returns. Returns null when the previous detection still runs (it
   * outlived its timeout): the frame is skipped, never queued. Throws on a
   * timeout or a detector failure.
   *
   * Camera frames use InputImage.fromMediaImage. Decoded frames whose width
   * is not a multiple of 4 (the 810x1440 squat clips) make ML Kit fail with
   * "Internal error" (see YuvPacking.needsPacking), so replay hands the
   * pixels over as packed NV21 (InputImage.fromByteArray) or, as a last
   * resort, as a bitmap; see [ReplayInput].
   */
  fun detect(image: Image, rotation: Int, input: ReplayInput, timeoutMs: Long): MlKitResult? {
    val crop = image.cropRect
    // Packed size, as in YuvPacking.toNv21: width a multiple of 4, height even.
    val packedW = YuvPacking.packedWidth(crop.width())
    val packedH = crop.height() and 1.inv()
    val inputImage = when (input) {
      ReplayInput.MEDIA_IMAGE -> InputImage.fromMediaImage(image, rotation)
      ReplayInput.NV21 -> InputImage.fromByteArray(
        YuvPacking.toNv21(image),
        packedW,
        packedH,
        rotation,
        InputImage.IMAGE_FORMAT_NV21,
      )
      ReplayInput.BITMAP -> InputImage.fromBitmap(YuvPacking.toBitmap(image), rotation)
    }
    val packed = input != ReplayInput.MEDIA_IMAGE
    val srcW = if (packed) packedW else image.width
    val srcH = if (packed) packedH else image.height
    val rotated = rotation == 90 || rotation == 270
    val width = (if (rotated) srcH else srcW).toDouble()
    val height = (if (rotated) srcW else srcH).toDouble()

    val task = synchronized(lock) {
      val busy = inFlight
      if (busy != null && !busy.isComplete) return null
      detector.process(inputImage).also { inFlight = it }
    }
    val start = SystemClock.elapsedRealtimeNanos()
    val pose = Tasks.await(task, timeoutMs, TimeUnit.MILLISECONDS)
    val inferenceMs = (SystemClock.elapsedRealtimeNanos() - start) / 1_000_000.0

    // No person: still a pose (every landmark v = 0) so the caller gets
    // inferenceMs for frames without a person too (MT-4). JS treats a pose
    // with no visible landmark as "no person".
    val landmarks = Array(LANDMARK_COUNT) { EMPTY }
    for (lm in pose.allPoseLandmarks) {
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
    return MlKitResult(landmarks, width, height, inferenceMs)
  }

  override fun close() {
    detector.close()
  }

  companion object {
    private const val LANDMARK_COUNT = 33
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
