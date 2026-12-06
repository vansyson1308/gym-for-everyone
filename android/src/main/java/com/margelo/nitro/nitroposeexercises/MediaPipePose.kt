package com.margelo.nitro.nitroposeexercises

import android.content.Context
import android.graphics.Bitmap
import android.os.SystemClock
import android.util.Log
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarkerResult
import java.io.Closeable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * MediaPipe Pose Landmarker (docs/adr/0006-pose-detector.md), one instance
 * per running mode: LIVE_STREAM for the camera, VIDEO for replay. The
 * options are fixed by the ADR's measurement protocol: one pose, default
 * confidences (0.5, as when the fixtures were extracted), no segmentation
 * mask, CPU delegate. Landmarks keep MediaPipe's own 33-point layout, the
 * layout of PoseFrame. Frames stay in memory and are never stored or sent.
 */
internal class MediaPipePose(
  context: Context,
  val variant: Variant,
  private val mode: RunningMode,
) : Closeable {

  enum class Variant(val asset: String) {
    LITE("gfe_models/pose_landmarker_lite.task"),
    FULL("gfe_models/pose_landmarker_full.task"),
  }

  private val converter = YuvToArgb()
  private val landmarker: PoseLandmarker

  // LIVE_STREAM hand-off: the caller submits one frame and waits for its
  // result (the camera runner already drops frames while a detection runs).
  private val liveLock = Any()
  private var waitingFor = -1L
  private var liveResult: PoseLandmarkerResult? = null
  private var liveDone: CountDownLatch? = null
  private var lastLiveTs = 0L

  init {
    val base = BaseOptions.builder()
      .setModelAssetPath(variant.asset)
      .setDelegate(Delegate.CPU)
      .build()
    val builder = PoseLandmarker.PoseLandmarkerOptions.builder()
      .setBaseOptions(base)
      .setRunningMode(mode)
      .setNumPoses(1)
      .setMinPoseDetectionConfidence(0.5f)
      .setMinPosePresenceConfidence(0.5f)
      .setMinTrackingConfidence(0.5f)
      .setOutputSegmentationMasks(false)
    if (mode == RunningMode.LIVE_STREAM) {
      builder
        .setResultListener { result, _ -> onLiveResult(result) }
        .setErrorListener { e -> Log.w(TAG, "live stream error", e) }
    }
    landmarker = PoseLandmarker.createFromOptions(context, builder.build())
  }

  private fun onLiveResult(result: PoseLandmarkerResult) {
    synchronized(liveLock) {
      if (result.timestampMs() != waitingFor) return
      liveResult = result
      liveDone?.countDown()
    }
  }

  /**
   * Converts the frame (rotation applied) and detects. Returns null when the
   * detection did not finish in [timeoutMs] (LIVE_STREAM dropped or slow).
   * [videoTimestampMs] is the frame time for VIDEO mode.
   */
  fun detect(
    image: android.media.Image,
    rotation: Int,
    mirrored: Boolean,
    videoTimestampMs: Long,
    timeoutMs: Long,
  ): NativePose? {
    val start = SystemClock.elapsedRealtimeNanos()
    val bitmap = converter.convert(image, rotation)
    val result = when (mode) {
      RunningMode.VIDEO ->
        landmarker.detectForVideo(BitmapImageBuilder(bitmap).build(), videoTimestampMs)
      RunningMode.LIVE_STREAM -> detectLive(bitmap, timeoutMs)
      else -> landmarker.detect(BitmapImageBuilder(bitmap).build())
    }
    // Conversion included: it is part of this detector's cost per frame
    // (ML Kit converts inside process()).
    val inferenceMs = (SystemClock.elapsedRealtimeNanos() - start) / 1_000_000.0
    if (result == null) return null
    return toNativePose(result, bitmap.width.toDouble(), bitmap.height.toDouble(), mirrored, inferenceMs)
  }

  private fun detectLive(bitmap: Bitmap, timeoutMs: Long): PoseLandmarkerResult? {
    val done = CountDownLatch(1)
    val ts: Long
    synchronized(liveLock) {
      // Timestamps must increase strictly.
      ts = maxOf(SystemClock.uptimeMillis(), lastLiveTs + 1)
      lastLiveTs = ts
      waitingFor = ts
      liveResult = null
      liveDone = done
    }
    landmarker.detectAsync(BitmapImageBuilder(bitmap).build(), ts)
    val finished = done.await(timeoutMs, TimeUnit.MILLISECONDS)
    synchronized(liveLock) {
      waitingFor = -1L
      liveDone = null
      return if (finished) liveResult else null
    }
  }

  override fun close() {
    landmarker.close()
  }

  companion object {
    private const val TAG = "MediaPipePose"
    private const val LANDMARK_COUNT = 33
    private val EMPTY = NativeLandmark(x = 0.0, y = 0.0, z = 0.0, v = 0.0)

    /**
     * No person: still a pose with every landmark v = 0 (as the ML Kit path
     * does), so inferenceMs is reported for every frame (MT-4).
     */
    fun toNativePose(
      result: PoseLandmarkerResult,
      width: Double,
      height: Double,
      mirrored: Boolean,
      inferenceMs: Double,
    ): NativePose {
      val pose = result.landmarks().firstOrNull()
      val landmarks = Array(LANDMARK_COUNT) { i ->
        val lm = pose?.getOrNull(i)
        if (lm == null) {
          EMPTY
        } else {
          NativeLandmark(
            x = lm.x().toDouble(),
            y = lm.y().toDouble(),
            z = lm.z().toDouble(),
            v = lm.visibility().orElse(0f).toDouble().coerceIn(0.0, 1.0),
          )
        }
      }
      return NativePose(
        landmarks = landmarks,
        width = width,
        height = height,
        mirrored = mirrored,
        inferenceMs = inferenceMs,
      )
    }
  }
}
