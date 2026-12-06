package com.margelo.nitro.nitroposeexercises

import com.google.mlkit.vision.pose.PoseDetection
import com.google.mlkit.vision.pose.PoseDetector
import com.google.mlkit.vision.pose.accurate.AccuratePoseDetectorOptions

/**
 * Build with every detector candidate (-PgfeDetectors=all,
 * docs/adr/0007-slim-apk.md): ML Kit fast and accurate, MediaPipe lite and
 * full. Used to measure the candidates again (ADR-0006); not the store APK.
 */
internal object ExtraDetectors {
  val models: Array<PoseModel> =
    arrayOf(PoseModel.FAST, PoseModel.ACCURATE, PoseModel.MPLITE, PoseModel.MPFULL)

  fun accurateMlKit(): PoseDetector = PoseDetection.getClient(
    AccuratePoseDetectorOptions.Builder()
      .setDetectorMode(AccuratePoseDetectorOptions.STREAM_MODE)
      .build()
  )
}
