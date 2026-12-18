package com.margelo.nitro.nitroposeexercises

import android.media.Image
import android.os.SystemClock
import android.util.Log
import androidx.annotation.Keep
import com.facebook.proguard.annotations.DoNotStrip
import com.margelo.nitro.NitroModules
import com.margelo.nitro.camera.HybridFrameSpec
import com.margelo.nitro.camera.public.NativeFrame
import com.margelo.nitro.core.Promise

/**
 * Pose detection only (docs/adr/0003-ts-core-on-js-thread.md): MediaPipe
 * Pose Landmarker, or ML Kit in the -PgfeDetectors=all build
 * (docs/adr/0006-pose-detector.md, docs/adr/0007-slim-apk.md; chosen with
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
  /** ML Kit (models fast / accurate), -PgfeDetectors=all build only. */
  private var mlKit: MlKitPose? = null
  /** MediaPipe in LIVE_STREAM mode for the camera (models mpLite / mpFull). */
  private var mediaPipe: MediaPipePose? = null
  private var currentModel: PoseModel = PoseModel.MPFULL
  /** True while a MediaPipe camera detection runs (ML Kit has its own guard). */
  private var mediaPipeBusy = false
  /** Camera pipeline (R10, see setCameraPipeline): worker mode by default. */
  @Volatile private var cameraWorker = true
  /** Device-lab measurement only: extra busy time after each detection. */
  @Volatile private var fakeBusyMs = 0L
  /** Frame time (ns) of the pose last returned in worker mode, or -1. */
  @Volatile private var returnedTsNs = -1L
  /** MediaPipe options for the next initialize() / openReplay() (R08). */
  @Volatile private var mpOptions = MediaPipeOptions(MediaPipeDelegate.CPU, ImageConverter.BULK)
  /** Step times per frame source, drained by JS (R08, ADR-0006 round 2). */
  private val cameraTimings = StepTimings()
  private val replayTimings = StepTimings()

  override val model: PoseModel
    get() = currentModel

  override fun initialize(model: PoseModel): Promise<Unit> {
    return Promise.async {
      synchronized(lock) {
        mlKit?.close()
        mlKit = null
        mediaPipe?.close()
        mediaPipe = null
        when (model) {
          // ML Kit and MediaPipe lite: only in the -PgfeDetectors=all build
          // (docs/adr/0007-slim-apk.md); the store build rejects them here.
          PoseModel.FAST, PoseModel.ACCURATE -> mlKit = MlKitPose(model)
          PoseModel.MPLITE, PoseModel.MPFULL -> mediaPipe = MediaPipePose(
            appContext(),
            variantOf(model)!!,
            MediaPipeMode.LIVE_STREAM,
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
      mlKit?.close()
      mlKit = null
      mediaPipe?.close()
      mediaPipe = null
    }
  }

  /** Models this APK carries (docs/adr/0007-slim-apk.md). */
  override fun availableModels(): Array<PoseModel> = ExtraDetectors.models.copyOf()

  override fun isReady(): Boolean = synchronized(lock) { mlKit != null || mediaPipe != null }

  override fun detectPoseIOS(frame: HybridFrameSpec): NativePose? = null

  override fun detectPoseAndroid(frame: HybridFrameSpec): NativePose? {
    val nativeFrame = frame as? NativeFrame ?: return null
    val imageProxy = nativeFrame.image ?: return null
    val mediaImage = imageProxy.image ?: return null
    synchronized(lock) { source = FrameSourceKind.CAMERA }
    val mp = synchronized(lock) { mediaPipe }
    if (mp != null) {
      val rotation = imageProxy.imageInfo.rotationDegrees
      if (!cameraWorker) return detectMediaPipeCamera(mp, mediaImage, rotation, frame.isMirrored)
      // Worker mode (R10): convert, leave for the detector thread, return the
      // newest finished pose; the caller disposes the frame right after.
      try {
        mp.submitCamera(mediaImage, rotation, frame.isMirrored, imageProxy.imageInfo.timestamp, fakeBusyMs)
      } catch (e: Exception) {
        warnRateLimited("MediaPipe camera conversion failed", e)
      }
      val r = mp.takeCameraResult() ?: return null
      returnedTsNs = r.frameTsNs
      return r.pose
    }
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
      val pose = mp.detect(mediaImage, rotation, mirrored, 0L, TIMEOUT_MS)
      // Device-lab measurement: busy longer while the frame is still held.
      val busy = fakeBusyMs
      if (busy > 0) Thread.sleep(busy)
      pose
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
   * camera frames and decoded replay frames both go to the same [MlKitPose]
   * (see MlKitPose.detect for the input kinds).
   */
  private fun detectImage(
    mediaImage: Image,
    rotation: Int,
    mirrored: Boolean,
    timeoutMs: Long,
    input: ReplayInput = ReplayInput.MEDIA_IMAGE,
  ): NativePose? {
    val ml = synchronized(lock) { mlKit } ?: return null
    lastError = null
    return try {
      val result = ml.detect(mediaImage, rotation, input, timeoutMs)
      if (result == null) {
        // The previous detection still runs: skip this frame.
        synchronized(lock) { skippedBusy++ }
        return null
      }
      val timings = if (synchronized(lock) { source } == FrameSourceKind.REPLAY) replayTimings else cameraTimings
      timings.delegate = null
      timings.record("infer", result.inferenceMs)
      NativePose(
        landmarks = result.landmarks,
        width = result.width,
        height = result.height,
        mirrored = mirrored,
        inferenceMs = result.inferenceMs,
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
  /** Frame statistics for this clip (R13 part E b, FrameStats.kt). */
  private var replayStats = false
  /** ADR-0017 colour options, measured on the frame-stats clips. */
  private var colourBench: ColourBench? = null
  private var replayFile = ""
  /** Diagnostic only: see openReplay. */
  private var replayWebTimestamps = false
  private var replayOpens = 0

  override val frameSource: FrameSourceKind
    get() = synchronized(lock) { source }

  override fun openReplay(path: String): Promise<ReplayInfo> {
    return Promise.async {
      synchronized(replayLock) {
        replay?.close()
        replayMediaPipe?.close()
        replayMediaPipe = null
        colourBench?.close()
        colourBench = null
        val variant = variantOf(synchronized(lock) { currentModel })
        if (variant != null) {
          // VIDEO mode: every frame in order, never dropped (ADR-0006).
          replayMediaPipe = MediaPipePose(appContext(), variant, MediaPipeMode.VIDEO, mpOptions, replayTimings)
        }
        lastReplayTs = -1L
        val decoder = ReplayDecoder(path)
        replay = decoder
        replayOpens++
        replayFile = java.io.File(path).name
        // Diagnostic only (C2 parity study, tools/device/parity): a clip copy
        // named `<clip>.cbl.mp4` is converted with bilinear chroma, one named
        // `<clip>.wts.mp4` gets the web page's timestamps (round(ms) + 1).
        // No clip of the device-replay plan carries these marks.
        replayMediaPipe?.chroma =
          if (replayFile.contains(".cbl.")) ChromaUpsampling.BILINEAR else ChromaUpsampling.NEAREST
        replayWebTimestamps = replayFile.contains(".wts.")
        replayStats = FrameStats.wanted(path)
        if (replayStats && replayMediaPipe != null) colourBench = ColourBench(path, replayFile, replayOpens)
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
            val ms = if (replayWebTimestamps) (decoded.ptsUs + 500) / 1000 + 1 else decoded.ptsUs / 1000
            val ts = maxOf(ms, lastReplayTs + 1)
            lastReplayTs = ts
            // ADR-0017: the decoder's declared range and matrix (rule c when unset).
            mp.declaredColour = decoder.declaredColour()
            val pose = mp.detect(image, decoder.rotation, false, ts, REPLAY_TIMEOUT_MS)
            val shown = mp.lastBitmap
            if (decoded.index == 0) {
              Log.i(
                TAG,
                "replay colour: ${decoder.colorFormat()} -> ${mp.colour.last.label} (${mp.colour.how})" +
                  " chroma=${mp.chroma} webTs=$replayWebTimestamps file=$replayFile",
              )
            }
            if (replayStats && shown != null) {
              val fmt = decoder.colorFormat()
              FrameStats.log(
                replayFile, replayOpens, decoded.index, decoded.ptsUs / 1000,
                mp.variant.toString(), fmt, image, shown,
                ",\"conv\":\"${mp.colour.last.label}\",\"how\":\"${mp.colour.how}\"",
              )
              colourBench?.frame(decoded.index, decoded.ptsUs / 1000, decoder.rotation, image, fmt, mp.colour.last)
              if (decoded.index == 0) {
                // Option 2a once per clip: MediaPipe given the YUV Image itself.
                // Its own landmarker (MediaPipePose.tryMediaImage): the replay's
                // timestamps and tracking are not touched.
                Log.i(FRAMESTATS_TAG, "{\"file\":\"$replayFile\",\"leg\":\"opt2a\",\"open\":$replayOpens," +
                  "\"result\":\"${mp.tryMediaImage(image, 0L).replace("\"", "'")}\"}")
              }
            }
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

  /**
   * G6 frame-skip replay (R10): decodes the next frame and releases it
   * without detection, so the decoder stays in step with the frames the
   * phone pipeline would drop. Same frame index and time as nextReplayFrame.
   */
  override fun skipReplayFrame(): Promise<ReplayFrame?> {
    return Promise.async {
      synchronized(replayLock) {
        val decoder = replay ?: return@async null
        val decoded = decoder.next() ?: return@async null
        try {
          ReplayFrame(
            index = decoded.index.toDouble(),
            tMs = decoded.ptsUs / 1000.0,
            decodeMs = decoded.decodeMs,
            pose = null,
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
      colourBench?.close()
      colourBench = null
    }
  }

  override fun setCameraPipeline(worker: Boolean, fakeBusyMs: Double) {
    cameraWorker = worker
    this.fakeBusyMs = if (fakeBusyMs > 0) fakeBusyMs.toLong() else 0L
    returnedTsNs = -1L
  }

  override fun cameraPoseTimestampNs(): Double = returnedTsNs.toDouble()

  override fun setMediaPipeOptions(options: MediaPipeOptions) {
    mpOptions = options
  }

  override fun drainTimings(): String =
    "{\"camera\":" + cameraTimings.drainJson() + ",\"replay\":" + replayTimings.drainJson() + "}"

  private fun appContext() =
    NitroModules.applicationContext ?: throw IllegalStateException("no application context")

  companion object {
    private const val TAG = "NitroPoseExercises"
    private const val FRAMESTATS_TAG = "GFE_FRAMESTATS"
    /**
     * Upper bound for one camera detection. The async runner drops camera
     * frames while it waits, so a long wait never blocks the camera; a short
     * one (200 ms before R05) abandoned detections that were still using the
     * frame's Image after it was released.
     */
    private const val TIMEOUT_MS = 1_000L
    /** Replay is offline: wait for slow detections instead of dropping them. */
    private const val REPLAY_TIMEOUT_MS = 10_000L

    /** MediaPipe model of a [PoseModel], or null for ML Kit. */
    private fun variantOf(model: PoseModel): MediaPipePose.Variant? = when (model) {
      PoseModel.MPLITE -> MediaPipePose.Variant.LITE
      PoseModel.MPFULL -> MediaPipePose.Variant.FULL
      PoseModel.FAST, PoseModel.ACCURATE -> null
    }
  }
}

/**
 * How a decoded replay frame is handed to ML Kit, from closest to the camera
 * path to most robust. Camera frames always use MEDIA_IMAGE.
 */
internal enum class ReplayInput { MEDIA_IMAGE, NV21, BITMAP }
