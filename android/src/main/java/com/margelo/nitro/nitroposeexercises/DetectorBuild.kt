package com.margelo.nitro.nitroposeexercises

/**
 * Running mode of a MediaPipe landmarker, without the MediaPipe SDK types:
 * the ML Kit-only build (docs/adr/0007-slim-apk.md) has no MediaPipe on its
 * class path, so the shared code must not name them.
 */
internal enum class MediaPipeMode { LIVE_STREAM, VIDEO }

/** Message of the error raised for a model this build does not carry. */
internal fun notInThisBuild(model: PoseModel): String =
  "pose model ${model.name.lowercase()} is not in this build " +
    "(ML Kit only, docs/adr/0007-slim-apk.md; build with -PgfeDetectors=all)"
