package com.margelo.nitro.nitroposeexercises

import android.graphics.Bitmap
import android.media.Image
import android.media.MediaMetadataRetriever
import android.os.SystemClock
import android.util.Log
import java.io.Closeable

/**
 * ADR-0017 measurement (replay of the frame-stats clips only, numbers only):
 * per frame, the time and the image statistics (FrameStats) of the colour
 * conversion options, next to the bitmap MediaPipe really got.
 *
 * - opt0-bt601-limited: our converter, always BT.601 limited (before R14);
 * - opt1-range: our converter with the coefficients [FrameColour] chose for
 *   this frame (the same pixels MediaPipe got);
 * - opt2c-mmr: the platform's own decode and conversion,
 *   MediaMetadataRetriever.getFramesAtIndex, in batches of [BATCH] frames
 *   (one call per frame would seek from the last key frame each time); its
 *   time is the batch time over the batch's frames.
 *
 * Option 2a (MediaImageBuilder) is tried once per clip by the caller.
 */
internal class ColourBench(path: String, private val file: String, private val open: Int) : Closeable {
  private val conv = YuvToArgb()
  private val mmr: MediaMetadataRetriever? = try {
    MediaMetadataRetriever().apply { setDataSource(path) }
  } catch (e: Exception) {
    Log.w(TAG, "colour bench: retriever failed: $e")
    null
  }
  private val frameCount =
    mmr?.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)?.toIntOrNull() ?: 0
  private var batch: List<Bitmap> = emptyList()
  private var batchStart = 0
  private var batchMsPerFrame = 0.0
  private var batchError: String? = null

  fun frame(index: Int, tMs: Long, rotation: Int, image: Image, fmt: String, chosen: YuvCoeffs) {
    for ((name, k) in listOf("opt0-bt601-limited" to YuvCoeffs.BT601_LIMITED, "opt1-range" to chosen)) {
      val t = SystemClock.elapsedRealtimeNanos()
      val b = conv.convertBulk(image, rotation, null, k)
      val ms = (SystemClock.elapsedRealtimeNanos() - t) / 1_000_000.0
      FrameStats.log(file, open, index, tMs, name, fmt, image, b, ",\"conv\":\"${k.label}\",\"ms\":$ms")
    }
    val r = mmr ?: return
    if (index < batchStart || index >= batchStart + batch.size) {
      for (b in batch) b.recycle()
      batch = emptyList()
      batchStart = index
      val n = minOf(BATCH, frameCount - index)
      if (n <= 0 || batchError != null) return
      val t = SystemClock.elapsedRealtimeNanos()
      batch = try {
        r.getFramesAtIndex(index, n)
      } catch (e: Exception) {
        batchError = "${e.javaClass.simpleName}: ${e.message}"
        Log.w(TAG, "colour bench: getFramesAtIndex failed: $batchError")
        emptyList()
      }
      batchMsPerFrame = if (batch.isEmpty()) 0.0 else
        (SystemClock.elapsedRealtimeNanos() - t) / 1_000_000.0 / batch.size
    }
    val b = batch.getOrNull(index - batchStart) ?: return
    FrameStats.log(
      file, open, index, tMs, "opt2c-mmr", fmt, image, b,
      ",\"conv\":\"platform-${b.config}\",\"ms\":$batchMsPerFrame",
    )
  }

  override fun close() {
    for (b in batch) b.recycle()
    batch = emptyList()
    try { mmr?.release() } catch (_: Exception) {}
  }

  companion object {
    private const val TAG = "GFE_FRAMESTATS"
    private const val BATCH = 30
  }
}
