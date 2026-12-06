package com.margelo.nitro.nitroposeexercises

import com.google.mlkit.vision.pose.PoseDetector

/**
 * Default build (docs/adr/0007-slim-apk.md): ML Kit fast only, the detector
 * chosen by ADR-0006. The other candidates are not in the APK.
 */
internal object ExtraDetectors {
  val models: Array<PoseModel> = arrayOf(PoseModel.FAST)

  fun accurateMlKit(): PoseDetector =
    throw UnsupportedOperationException(notInThisBuild(PoseModel.ACCURATE))
}
