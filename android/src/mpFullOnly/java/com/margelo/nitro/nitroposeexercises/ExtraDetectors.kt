package com.margelo.nitro.nitroposeexercises

/**
 * Store build (docs/adr/0007-slim-apk.md, R10): MediaPipe Pose Landmarker
 * full only, the detector chain of ADR-0006 round 4 (GPU, then CPU). The
 * other candidates are not in the APK.
 */
internal object ExtraDetectors {
  val models: Array<PoseModel> = arrayOf(PoseModel.MPFULL)
}
