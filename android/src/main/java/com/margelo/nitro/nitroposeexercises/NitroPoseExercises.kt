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
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.margelo.nitro.NitroModules
import com.margelo.nitro.camera.HybridFrameSpec
import com.margelo.nitro.camera.public.NativeFrame
import com.margelo.nitro.core.Promise
import java.util.concurrent.TimeUnit

/**
 * Pose detection only (docs/adr/0003-ts-core-on-js-thread.md): ML Kit or
 * MediaPipe Pose Landmarker (docs/adr/0006-pose-detector.md, chosen with
 * [initialize]) runs on the camera frame and the landmarks are returned in
 * MediaPipe order. Rep counting and form rules live in the TypeScript core
 * (packages/core). Frames are processed in memory and never stored or sent
 * anywhere.
 */
@Keep
@DoNotStrip
class NitroPoseExercises : HybridNitroPoseExercisesSpec() {

  private val lock = Any()
  private val replayLock = Any()
  private var detector: PoseDetector? = null
  /** MediaPipe in LIVE_STREAM mode for the camera (models mpLite / mpFull). */
  private var mediaPipe: MediaPipePose? = null
  private var currentModel: PoseModel = PoseModel.FAST
  /** True while a MediaPipe camera detection runs (same role as [inFlight]). */
  private var mediaPipeBusy = false
  /** MediaPipe options for the next initialize() / openReplay() (R08). */
  @Volatile private var mpOptions = MediaPipeOptions(MediaPipeDelegate.CPU, ImageConverter.BULK)
  /** Step times per frame source, drained by JS (R08, ADR-0006 round 2). */
  private val cameraTimings = StepTimings()
  private val replayTimings = StepTimings()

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
        detector = null
        mediaPipe?.close()
        mediaPipe = null
        when (model) {
          PoseModel.FAST -> detector = PoseDetection.getClient(
            PoseDetectorOptions.Builder()
              .setDetectorMode(PoseDetectorOptions.STREAM_MODE)
              .build()
          )
          PoseModel.ACCURATE -> detector = PoseDetection.getClient(
            AccuratePoseDetectorOptions.Builder()
              .setDetectorMode(AccuratePoseDetectorOptions.STREAM_MODE)
              .build()
          )
          PoseModel.MPLITE, PoseModel.MPFULL -> mediaPipe = MediaPipePose(
            appContext(),
            variantOf(model)!!,
            RunningMode.LIVE_STREAM,
            mpOptions,
            cameraTimings,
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
      mediaPipe?.close()
      mediaPipe = null
    }
  }

  override fun isReady(): Boolean = synchronized(lock) { detector != null || mediaPipe != null }

  override fun detectPoseIOS(frame: HybridFrameSpec): NativePose? = null

  override fun detectPoseAndroid(frame: HybridFrameSpec): NativePose? {
    val nativeFrame = frame as? NativeFrame ?: return null
    val imageProxy = nativeFrame.image ?: return null
    val mediaImage = imageProxy.image ?: return null
    synchronized(lock) { source = FrameSourceKind.CAMERA }
    val mp = synchronized(lock) { mediaPipe }
    if (mp != null) return detectMediaPipeCamera(mp, mediaImage, imageProxy.imageInfo.rotationDegrees, frame.isMirrored)
    return detectImage(
      mediaImage,
      imageProxy.imageInfo.rotationDegrees,
      frame.isMirrored,
      TIMEOUT_MS,
    )
  }

  /**
   * MediaPipe camera path (LIVE_STREAM). Like the ML Kit path, a frame that
   * arrives while the previous detection still runs is skipped, never queued.
   */
  private fun detectMediaPipeCamera(
    mp: MediaPipePose,
    mediaImage: Image,
    rotation: Int,
    mirrored: Boolean,
  ): NativePose? {
    synchronized(lock) {
      if (mediaPipeBusy) {
        skippedBusy++
        return null
      }
      mediaPipeBusy = true
    }
    return try {
      mp.detect(mediaImage, rotation, mirrored, 0L, TIMEOUT_MS)
    } catch (e: Exception) {
      warnRateLimited("MediaPipe camera detection failed", e)
      null
    } finally {
      synchronized(lock) { mediaPipeBusy = false }
    }
  }

  private fun warnRateLimited(what: String, e: Exception) {
    val now = SystemClock.elapsedRealtime()
    if (now - lastWarnMs > 5_000) {
      lastWarnMs = now
      Log.w(TAG, "$what: ${e.javaClass.simpleName}: ${e.message}", e)
    }
  }

  /**
   * The one ML Kit detection path for every frame source (docs/adr/0005-device-lab.md):
   * a YUV_420_888 [Image] goes to the same ML Kit PoseDetector. Camera frames
   * and decoded replay frames both arrive here. Camera frames use
   * InputImage.fromMediaImage. Decoded frames whose width is not a multiple
   * of 4 (the 810x1440 squat clips) make ML Kit fail with "Internal error"
   * (see YuvPacking.needsPacking), so replay hands the pixels over as packed NV21
   * (InputImage.fromByteArray) or, as a last resort, as a bitmap; see
   * [ReplayInput].
   */
  private fun detectImage(
    mediaImage: Image,
    rotation: Int,
    mirrored: Boolean,
    timeoutMs: Long,
    input: ReplayInput = ReplayInput.MEDIA_IMAGE,
  ): NativePose? {
    val poseDetector = synchronized(lock) { detector } ?: return null
    lastError = null
    return try {
      val crop = mediaImage.cropRect
      // Packed size, as in YuvPacking.toNv21: width a multiple of 4, height even.
      val packedW = YuvPacking.packedWidth(crop.width())
      val packedH = crop.height() and 1.inv()
      val inputImage = when (input) {
        ReplayInput.MEDIA_IMAGE -> InputImage.fromMediaImage(mediaImage, rotation)
        ReplayInput.NV21 -> InputImage.fromByteArray(
          YuvPacking.toNv21(mediaImage),
          packedW,
          packedH,
          rotation,
          InputImage.IMAGE_FORMAT_NV21,
        )
        ReplayInput.BITMAP -> InputImage.fromBitmap(YuvPacking.toBitmap(mediaImage), rotation)
      }
      val packed = input != ReplayInput.MEDIA_IMAGE
      val srcW = if (packed) packedW else mediaImage.width
      val srcH = if (packed) packedH else mediaImage.height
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
      val timings = if (synchronized(lock) { source } == FrameSourceKind.REPLAY) replayTimings else cameraTimings
      timings.delegate = null
      timings.record("infer", inferenceMs)

      val detected = pose.allPoseLandmarks
      // No person: still a pose (every landmark v = 0) so the caller gets
      // inferenceMs for frames without a person too (MT-4). JS treats a pose
      // with no visible landmark as "no person".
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
      lastError = e
      val now = SystemClock.elapsedRealtime()
      if (now - lastWarnMs > 5_000) {
        if (!loggedCause) {
          // The full chain once: ML Kit's "Internal error" hides the cause.
          loggedCause = true
          Log.w(TAG, "detectImage failed (input=$input)", e)
        }
        lastWarnMs = now
        Log.w(TAG, "detectImage: ${e.javaClass.simpleName}: ${e.message} (busy skips: $skippedBusy)")
      }
      null
    }
  }

  private var skippedBusy = 0L
  /** Error of the last detectImage call on this thread's frame, if any. */
  @Volatile private var lastError: Exception? = null
  @Volatile private var loggedCause = false
  /** Replay: the input kind that works for the current clip. */
  private var replayInput = ReplayInput.MEDIA_IMAGE
  @Volatile private var lastWarnMs = 0L

  // ---- Replay (test build only; docs/adr/0005-device-lab.md, MT-3) ----

  private var source: FrameSourceKind = FrameSourceKind.CAMERA
  private var replay: ReplayDecoder? = null
  /** MediaPipe in VIDEO mode for replay, when the current model is MediaPipe. */
  private var replayMediaPipe: MediaPipePose? = null
  private var lastReplayTs = -1L

  override val frameSource: FrameSourceKind
    get() = synchronized(lock) { source }

  override fun openReplay(path: String): Promise<ReplayInfo> {
    return Promise.async {
      synchronized(replayLock) {
        replay?.close()
        replayMediaPipe?.close()
        replayMediaPipe = null
        val variant = variantOf(synchronized(lock) { currentModel })
        if (variant != null) {
          // VIDEO mode: every frame in order, never dropped (ADR-0006).
          replayMediaPipe = MediaPipePose(appContext(), variant, RunningMode.VIDEO, mpOptions, replayTimings)
        }
        lastReplayTs = -1L
        val decoder = ReplayDecoder(path)
        replay = decoder
        replayInput = ReplayInput.MEDIA_IMAGE
        loggedCause = false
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
          val image = decoded.image
          if (decoded.index == 0) {
            val p = image.planes
            Log.i(
              TAG,
              "replay frame layout: format=${image.format} ${image.width}x${image.height} " +
                "crop=${image.cropRect} y=${p[0].rowStride}/${p[0].pixelStride} " +
                "u=${p[1].rowStride}/${p[1].pixelStride} v=${p[2].rowStride}/${p[2].pixelStride} " +
                "rotation=${decoder.rotation}",
            )
          }
          val mp = replayMediaPipe
          if (mp != null) {
            // Strictly increasing timestamps, from the frame's own time.
            val ts = maxOf(decoded.ptsUs / 1000, lastReplayTs + 1)
            lastReplayTs = ts
            val pose = mp.detect(image, decoder.rotation, false, ts, REPLAY_TIMEOUT_MS)
            if (decoded.index == 0) Log.i(TAG, "replay input: MediaPipe ${mp.variant} (VIDEO)")
            return@async ReplayFrame(
              index = decoded.index.toDouble(),
              tMs = decoded.ptsUs / 1000.0,
              decodeMs = decoded.decodeMs,
              pose = pose,
            )
          }
          if (decoded.index == 0 && YuvPacking.needsPacking(image)) {
            replayInput = ReplayInput.NV21
          }
          var pose = detectImage(image, decoder.rotation, false, REPLAY_TIMEOUT_MS, replayInput)
          // ML Kit failed (not "no person"): step down to the next input kind
          // for this frame and keep it for the rest of the clip. The kind in
          // use is logged so the report can say which path ran.
          while (lastError != null && replayInput != ReplayInput.BITMAP) {
            val next = ReplayInput.values()[replayInput.ordinal + 1]
            Log.w(TAG, "replay: input $replayInput failed, switching to $next", lastError)
            replayInput = next
            pose = detectImage(image, decoder.rotation, false, REPLAY_TIMEOUT_MS, replayInput)
          }
          if (decoded.index == 0) Log.i(TAG, "replay input: $replayInput")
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
      replayMediaPipe?.close()
      replayMediaPipe = null
    }
  }

  override fun setMediaPipeOptions(options: MediaPipeOptions) {
    mpOptions = options
  }

  override fun drainTimings(): String =
    "{\"camera\":" + cameraTimings.drainJson() + ",\"replay\":" + replayTimings.drainJson() + "}"

  private fun appContext() =
    NitroModules.applicationContext ?: throw IllegalStateException("no application context")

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

    /** MediaPipe model of a [PoseModel], or null for ML Kit. */
    private fun variantOf(model: PoseModel): MediaPipePose.Variant? = when (model) {
      PoseModel.MPLITE -> MediaPipePose.Variant.LITE
      PoseModel.MPFULL -> MediaPipePose.Variant.FULL
      PoseModel.FAST, PoseModel.ACCURATE -> null
    }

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

/**
 * How a decoded replay frame is handed to ML Kit, from closest to the camera
 * path to most robust. Camera frames always use MEDIA_IMAGE.
 */
internal enum class ReplayInput { MEDIA_IMAGE, NV21, BITMAP }
