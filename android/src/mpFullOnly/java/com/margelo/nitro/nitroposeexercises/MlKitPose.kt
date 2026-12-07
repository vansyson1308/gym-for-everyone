package com.margelo.nitro.nitroposeexercises

import android.media.Image
import java.io.Closeable

/**
 * Stand-in for ML Kit in the store build (docs/adr/0007-slim-apk.md, R10):
 * same constructor and members as the real class in src/allDetectors, but
 * creating it always fails, so initialize() rejects with a clear message
 * instead of crashing. ML Kit left the detector chain (ADR-0006 round 3/4).
 */
internal class MlKitPose(val model: PoseModel) : Closeable {

  init {
    throw UnsupportedOperationException(notInThisBuild(model))
  }

  @Suppress("UNUSED_PARAMETER")
  fun detect(image: Image, rotation: Int, input: ReplayInput, timeoutMs: Long): MlKitResult? = null

  override fun close() {}
}
