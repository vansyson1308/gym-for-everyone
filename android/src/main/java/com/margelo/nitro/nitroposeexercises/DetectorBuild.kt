package com.margelo.nitro.nitroposeexercises

/**
 * Running mode of a MediaPipe landmarker, without the MediaPipe SDK types,
 * so that the shared code (NitroPoseExercises) names no SDK type.
 */
internal enum class MediaPipeMode { LIVE_STREAM, VIDEO }

/**
 * One ML Kit detection (MlKitPose, -PgfeDetectors=all build only):
 * landmarks in MediaPipe order, normalised by [width] x [height] of the
 * upright image. ML Kit types stay out of the shared code: the store build
 * has no ML Kit on its class path (docs/adr/0007-slim-apk.md, R10).
 */
internal class MlKitResult(
  val landmarks: Array<NativeLandmark>,
  val width: Double,
  val height: Double,
  val inferenceMs: Double,
)

/** Message of the error raised for a model this build does not carry. */
internal fun notInThisBuild(model: PoseModel): String =
  "pose model ${model.name.lowercase()} is not in this build " +
    "(store build: MediaPipe full only, docs/adr/0007-slim-apk.md; build with -PgfeDetectors=all)"
