package com.margelo.nitro.nitroposeexercises

/**
 * Build with every detector candidate (-PgfeDetectors=all,
 * docs/adr/0007-slim-apk.md): ML Kit fast and accurate, MediaPipe lite and
 * full. Used to measure the candidates again (ADR-0006); not the store APK.
 */
internal object ExtraDetectors {
  val models: Array<PoseModel> =
    arrayOf(PoseModel.FAST, PoseModel.ACCURATE, PoseModel.MPLITE, PoseModel.MPFULL)
}
