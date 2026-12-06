package com.margelo.nitro.nitroposeexercises

import android.content.Context
import java.io.Closeable

/**
 * Stand-in for MediaPipe Pose Landmarker in the ML Kit-only build
 * (docs/adr/0007-slim-apk.md): same constructor as the real class in
 * src/allDetectors, but creating it always fails, so initialize() and
 * openReplay() reject with a clear message instead of crashing.
 */
internal class MediaPipePose(
  @Suppress("UNUSED_PARAMETER") context: Context,
  val variant: Variant,
  @Suppress("UNUSED_PARAMETER") mode: MediaPipeMode,
  @Suppress("UNUSED_PARAMETER") options: MediaPipeOptions,
  @Suppress("UNUSED_PARAMETER") timings: StepTimings,
) : Closeable {

  enum class Variant(val model: PoseModel) {
    LITE(PoseModel.MPLITE),
    FULL(PoseModel.MPFULL),
  }

  init {
    throw UnsupportedOperationException(notInThisBuild(variant.model))
  }

  @Suppress("UNUSED_PARAMETER")
  fun detect(
    image: android.media.Image,
    rotation: Int,
    mirrored: Boolean,
    videoTimestampMs: Long,
    timeoutMs: Long,
  ): NativePose? = null

  override fun close() {}
}
