package com.margelo.nitro.nitroposeexercises

import android.content.Context
import android.graphics.Bitmap
import android.os.SystemClock
import android.util.Log
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.framework.image.MPImage
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarkerResult
import java.io.Closeable
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * MediaPipe Pose Landmarker (docs/adr/0006-pose-detector.md), one instance
 * per running mode: LIVE_STREAM for the camera, VIDEO for replay. Options
 * fixed by the ADR: one pose, default confidences (0.5, as when the fixtures
 * were extracted), no segmentation mask. The delegate is CPU or GPU (R08,
 * ADR-0006 round 2). Landmarks keep MediaPipe's own 33-point layout, the
 * layout of PoseFrame. Frames stay in memory and are never stored or sent.
 *
 * Threads: the landmarker is created, used and closed on one thread of its
 * own (the official sample creates a GPU landmarker on the thread that
 * submits frames). The YUV conversion runs on the caller's thread, so the
 * camera Image is never used after [detect] returns.
 *
 * GPU fallback: when the GPU landmarker cannot be created, or a detection on
 * it fails, the instance switches to CPU for the rest of its life and
 * records why in [StepTimings.fallback] (logged as GFE_DIAG by JS). The app
 * never crashes because the GPU is missing.
 */
internal class MediaPipePose(
  private val context: Context,
  val variant: Variant,
  private val mode: MediaPipeMode,
  private val options: MediaPipeOptions,
  private val timings: StepTimings,
) : Closeable {

  enum class Variant(val asset: String, val model: PoseModel) {
    LITE("gfe_models/pose_landmarker_lite.task", PoseModel.MPLITE),
    FULL("gfe_models/pose_landmarker_full.task", PoseModel.MPFULL),
  }

  init {
    // First, before any resource: the store build carries the full model
    // only (docs/adr/0007-slim-apk.md).
    if (variant.model !in ExtraDetectors.models) {
      throw UnsupportedOperationException(notInThisBuild(variant.model))
    }
  }

  private val converter = YuvToArgb()
  private val worker: ExecutorService = Executors.newSingleThreadExecutor { r ->
    Thread(r, "gfe-mediapipe-${mode.name.lowercase()}")
  }

  // Touched only on [worker].
  private var landmarker: PoseLandmarker? = null
  private var active: MediaPipeDelegate = options.delegate

  // LIVE_STREAM hand-off: the caller submits one frame and waits for its
  // result (the camera runner already drops frames while a detection runs).
  private val liveLock = Any()
  private var waitingFor = -1L
  private var liveResult: PoseLandmarkerResult? = null
  private var liveError: RuntimeException? = null
  private var liveDone: CountDownLatch? = null
  private var lastLiveTs = 0L

  init {
    timings.fallback = null
    timings.delegate = null
  }

  private fun create(delegate: MediaPipeDelegate): PoseLandmarker {
    val base = BaseOptions.builder()
      .setModelAssetPath(variant.asset)
      .setDelegate(if (delegate == MediaPipeDelegate.GPU) Delegate.GPU else Delegate.CPU)
      .build()
    val builder = PoseLandmarker.PoseLandmarkerOptions.builder()
      .setBaseOptions(base)
      .setRunningMode(
        if (mode == MediaPipeMode.VIDEO) RunningMode.VIDEO else RunningMode.LIVE_STREAM
      )
      .setNumPoses(1)
      .setMinPoseDetectionConfidence(0.5f)
      .setMinPosePresenceConfidence(0.5f)
      .setMinTrackingConfidence(0.5f)
      .setOutputSegmentationMasks(false)
    if (mode == MediaPipeMode.LIVE_STREAM) {
      builder
        .setResultListener { result, _ -> onLiveResult(result) }
        .setErrorListener { e -> onLiveError(e) }
    }
    return PoseLandmarker.createFromOptions(context, builder.build())
  }

  /** On [worker]: the landmarker, created on first use. */
  private fun ensure(): PoseLandmarker {
    landmarker?.let { return it }
    val t = SystemClock.elapsedRealtimeNanos()
    val lm = try {
      create(active)
    } catch (e: Exception) {
      if (active != MediaPipeDelegate.GPU) throw e
      fallBack("create", e)
      create(active)
    }
    YuvToArgb.lap(timings, "create", t)
    timings.delegate = active.name.lowercase()
    landmarker = lm
    return lm
  }

  /** On [worker]: GPU failed; CPU from now on. */
  private fun fallBack(where: String, e: Throwable) {
    Log.w(TAG, "GPU delegate failed at $where, falling back to CPU", e)
    timings.fallback = "$where: ${e.javaClass.simpleName}: ${e.message}"
    active = MediaPipeDelegate.CPU
    try {
      landmarker?.close()
    } catch (_: Exception) {
    }
    landmarker = null
  }

  private fun onLiveResult(result: PoseLandmarkerResult) {
    synchronized(liveLock) {
      if (result.timestampMs() != waitingFor) return
      liveResult = result
      liveDone?.countDown()
    }
  }

  private fun onLiveError(e: RuntimeException) {
    Log.w(TAG, "live stream error", e)
    synchronized(liveLock) {
      liveError = e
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
    val bitmap = convert(image, rotation, null)
    lastBitmap = bitmap
    var t = SystemClock.elapsedRealtimeNanos()
    val mpImage = BitmapImageBuilder(bitmap).build()
    t = YuvToArgb.lap(timings, "mpimage", t)
    // The Image is no longer needed: only the bitmap goes to the worker.
    val task = worker.submit(Callable { detectOnWorker(mpImage, bitmap, videoTimestampMs, timeoutMs) })
    val result = try {
      task.get(timeoutMs + WORKER_SLACK_MS, TimeUnit.MILLISECONDS)
    } catch (e: java.util.concurrent.TimeoutException) {
      null
    } catch (e: java.util.concurrent.ExecutionException) {
      throw (e.cause as? Exception) ?: e
    }
    t = YuvToArgb.lap(timings, "infer", t)
    if (result == null) return null
    // Conversion included: it is part of this detector's cost per frame
    // (ML Kit converts inside process()).
    val inferenceMs = (SystemClock.elapsedRealtimeNanos() - start) / 1_000_000.0
    val pose = toNativePose(result, bitmap.width.toDouble(), bitmap.height.toDouble(), mirrored, inferenceMs)
    YuvToArgb.lap(timings, "post", t)
    return pose
  }

  /**
   * The bitmap the last [detect] gave MediaPipe (replay frame statistics,
   * R13 part E b). Valid until the converter reuses it two frames later.
   */
  var lastBitmap: Bitmap? = null
    private set

  /** Colour range and matrix of this detector's stream (ADR-0017). */
  val colour = FrameColour()

  /**
   * Replay: the decoder's (KEY_COLOR_RANGE, KEY_COLOR_STANDARD), -1 when
   * unset. Null for the camera, whose frames carry their own dataspace.
   */
  @Volatile var declaredColour: Pair<Int, Int>? = null

  /**
   * Diagnostic only (C2 parity study, tools/device/parity): chroma filter of
   * the bulk converter. Replay sets it from the clip's file name; the camera
   * never does, so the app's frames stay NEAREST.
   */
  @Volatile var chroma: ChromaUpsampling = ChromaUpsampling.NEAREST

  /** YUV → upright ARGB bitmap, never into [avoid]. */
  private fun convert(image: android.media.Image, rotation: Int, avoid: Bitmap?): Bitmap {
    val t = SystemClock.elapsedRealtimeNanos()
    val d = declaredColour
    val k = if (d != null) colour.coeffs(image, d.first, d.second) else colour.coeffsForCamera(image)
    YuvToArgb.lap(timings, "range", t)
    return if (options.converter == ImageConverter.PERPIXEL) {
      converter.convertPerPixel(image, rotation, timings, k) // a new bitmap each time
    } else {
      converter.convertBulk(image, rotation, timings, k, avoid, chroma)
    }
  }

  // ---- Camera worker mode (R10, docs/adr/0006-pose-detector.md round 4) ----
  //
  // The camera thread only converts (into one of the converter's two
  // bitmaps, never the one being detected) and leaves the frame in a slot of
  // depth 1; [worker] takes it from there. A frame still waiting when the
  // next one arrives is replaced (counted in [replaced]). The camera Image
  // is released by the caller as soon as [submitCamera] returns.

  /** A converted camera frame waiting in the slot. */
  private class Pending(
    val bitmap: Bitmap,
    val frameTsNs: Long,
    val mirrored: Boolean,
    val convertMs: Double,
    val readyNs: Long,
  )

  /** A finished camera detection and the time of its frame. */
  class CameraResult(val pose: NativePose, val frameTsNs: Long)

  private val slotLock = Any()
  // Guarded by [slotLock].
  private var pending: Pending? = null
  private var inUse: Bitmap? = null
  private var draining = false
  private var latest: CameraResult? = null
  private var replacedCount = 0L
  @Volatile private var closed = false
  @Volatile private var lastWorkerWarnMs = 0L

  /** Frames replaced in the slot before a detection took them. */
  val replaced: Long
    get() = synchronized(slotLock) { replacedCount }

  /**
   * Converts [image] and leaves it for the worker. [fakeBusyMs] > 0 keeps
   * the worker busy that much longer after each detection (device-lab
   * measurement of the pipeline, R10 Part C).
   */
  fun submitCamera(
    image: android.media.Image,
    rotation: Int,
    mirrored: Boolean,
    frameTsNs: Long,
    fakeBusyMs: Long,
  ) {
    val start = SystemClock.elapsedRealtimeNanos()
    val avoid = synchronized(slotLock) {
      if (pending != null) {
        pending = null
        replacedCount++
        timings.count("replaced")
      }
      inUse
    }
    val bitmap = convert(image, rotation, avoid)
    val ready = SystemClock.elapsedRealtimeNanos()
    timings.record("convert", (ready - start) / 1_000_000.0)
    synchronized(slotLock) {
      if (closed) return
      pending = Pending(bitmap, frameTsNs, mirrored, (ready - start) / 1_000_000.0, ready)
      if (!draining) {
        draining = true
        worker.execute { drain(fakeBusyMs) }
      }
    }
  }

  /** The newest finished camera detection not taken before, if any. */
  fun takeCameraResult(): CameraResult? = synchronized(slotLock) {
    val r = latest
    latest = null
    r
  }

  /** On [worker]: detects the slot's frame until the slot stays empty. */
  private fun drain(fakeBusyMs: Long) {
    while (true) {
      val p = synchronized(slotLock) {
        val next = pending
        if (next == null || closed) {
          inUse = null
          draining = false
          return
        }
        pending = null
        inUse = next.bitmap
        next
      }
      try {
        val t = SystemClock.elapsedRealtimeNanos()
        timings.record("queue", (t - p.readyNs) / 1_000_000.0)
        val result = detectOnWorker(BitmapImageBuilder(p.bitmap).build(), p.bitmap, 0L, CAMERA_TIMEOUT_MS)
        val inferMs = (SystemClock.elapsedRealtimeNanos() - t) / 1_000_000.0
        timings.record("infer", inferMs)
        if (fakeBusyMs > 0) Thread.sleep(fakeBusyMs)
        if (result != null) {
          // Conversion included, as in [detect].
          val pose = toNativePose(
            result,
            p.bitmap.width.toDouble(),
            p.bitmap.height.toDouble(),
            p.mirrored,
            p.convertMs + inferMs,
          )
          synchronized(slotLock) { latest = CameraResult(pose, p.frameTsNs) }
        }
      } catch (e: InterruptedException) {
        synchronized(slotLock) {
          inUse = null
          draining = false
        }
        return
      } catch (e: Exception) {
        val now = SystemClock.elapsedRealtime()
        if (now - lastWorkerWarnMs > 5_000) {
          lastWorkerWarnMs = now
          Log.w(TAG, "camera worker detection failed: ${e.javaClass.simpleName}: ${e.message}", e)
        }
      }
    }
  }

  /**
   * ADR-0017 option 2a (measurement only): MediaPipe given the YUV [image]
   * itself through MediaImageBuilder, no conversion of ours. VIDEO mode.
   * Returns "ok: <n> poses" or the error MediaPipe raised.
   */
  fun tryMediaImage(image: android.media.Image, videoTimestampMs: Long): String {
    if (mode != MediaPipeMode.VIDEO) return "skipped: not VIDEO mode"
    return try {
      val mpImage = com.google.mediapipe.framework.image.MediaImageBuilder(image).build()
      // A landmarker of its own: VIDEO mode tracks from frame to frame, and
      // this extra call must not change the replay's landmarks.
      val r = worker.submit(Callable {
        val lm = create(MediaPipeDelegate.CPU)
        try {
          lm.detectForVideo(mpImage, videoTimestampMs)
        } finally {
          lm.close()
        }
      }).get(30, TimeUnit.SECONDS)
      "ok: ${r.landmarks().size} poses"
    } catch (e: Throwable) {
      val c = (e as? java.util.concurrent.ExecutionException)?.cause ?: e
      "${c.javaClass.simpleName}: ${c.message}"
    }
  }

  /** On [worker]: one detection, with one retry on CPU if the GPU fails. */
  private fun detectOnWorker(
    mpImage: MPImage,
    bitmap: Bitmap,
    videoTimestampMs: Long,
    timeoutMs: Long,
  ): PoseLandmarkerResult? {
    return try {
      runOnce(ensure(), mpImage, videoTimestampMs, timeoutMs)
    } catch (e: Exception) {
      if (active != MediaPipeDelegate.GPU) throw e
      fallBack("detect", e)
      runOnce(ensure(), BitmapImageBuilder(bitmap).build(), videoTimestampMs + 1, timeoutMs)
    }
  }

  private fun runOnce(
    lm: PoseLandmarker,
    mpImage: MPImage,
    videoTimestampMs: Long,
    timeoutMs: Long,
  ): PoseLandmarkerResult? = when (mode) {
    MediaPipeMode.VIDEO -> lm.detectForVideo(mpImage, videoTimestampMs)
    MediaPipeMode.LIVE_STREAM -> detectLive(lm, mpImage, timeoutMs)
  }

  private fun detectLive(lm: PoseLandmarker, mpImage: MPImage, timeoutMs: Long): PoseLandmarkerResult? {
    val done = CountDownLatch(1)
    val ts: Long
    synchronized(liveLock) {
      // Timestamps must increase strictly.
      ts = maxOf(SystemClock.uptimeMillis(), lastLiveTs + 1)
      lastLiveTs = ts
      waitingFor = ts
      liveResult = null
      liveError = null
      liveDone = done
    }
    lm.detectAsync(mpImage, ts)
    val finished = done.await(timeoutMs, TimeUnit.MILLISECONDS)
    synchronized(liveLock) {
      waitingFor = -1L
      liveDone = null
      liveError?.let { throw it }
      return if (finished) liveResult else null
    }
  }

  override fun close() {
    closed = true
    try {
      worker.submit {
        landmarker?.close()
        landmarker = null
      }.get(5, TimeUnit.SECONDS)
    } catch (e: Exception) {
      Log.w(TAG, "close: ${e.javaClass.simpleName}: ${e.message}")
    } finally {
      worker.shutdown()
    }
  }

  companion object {
    private const val TAG = "MediaPipePose"
    private const val LANDMARK_COUNT = 33
    /** Extra wait for the worker beyond the detection timeout (create, GPU init). */
    private const val WORKER_SLACK_MS = 10_000L
    /** Camera worker mode: upper bound for one detection. */
    private const val CAMERA_TIMEOUT_MS = 1_000L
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
