package com.margelo.nitro.nitroposeexercises

import android.graphics.Bitmap
import android.media.Image

/**
 * YUV_420_888 [Image] → upright ARGB_8888 [Bitmap] for MediaPipe Pose
 * Landmarker (docs/adr/0006-pose-detector.md). Camera frames and decoded
 * replay frames use this same function. The rotation is applied while
 * converting, so MediaPipe gets an upright image and its normalized
 * landmarks are relative to the upright frame, like ML Kit's after our
 * width/height swap. BT.601 limited range, as in [YuvPacking.toBitmap].
 *
 * Not thread-safe: one instance per detector, the pixel buffer is reused
 * between frames (MediaPipe copies the bitmap into its own packet when the
 * frame is submitted, and callers wait for the result before the next frame).
 */
internal class YuvToArgb {
  private var pixels = IntArray(0)

  /** Output size for a crop of [w]x[h] rotated by [rotation] degrees. */
  fun outputSize(w: Int, h: Int, rotation: Int): Pair<Int, Int> =
    if (rotation == 90 || rotation == 270) Pair(h, w) else Pair(w, h)

  fun convert(image: Image, rotation: Int): Bitmap {
    val crop = image.cropRect
    val w = crop.width()
    val h = crop.height()
    val (outW, outH) = outputSize(w, h, rotation)
    if (pixels.size != w * h) pixels = IntArray(w * h)
    val (yPlane, uPlane, vPlane) = image.planes
    val y = yPlane.buffer
    val u = uPlane.buffer
    val v = vPlane.buffer
    val yRow = yPlane.rowStride
    val yPix = yPlane.pixelStride
    val uRow = uPlane.rowStride
    val uPix = uPlane.pixelStride
    val vRow = vPlane.rowStride
    val vPix = vPlane.pixelStride
    for (row in 0 until h) {
      val sy = crop.top + row
      val yBase = sy * yRow
      val uBase = (sy / 2) * uRow
      val vBase = (sy / 2) * vRow
      for (col in 0 until w) {
        val sx = crop.left + col
        val yy = (y.get(yBase + sx * yPix).toInt() and 0xff) - 16
        val uu = (u.get(uBase + (sx / 2) * uPix).toInt() and 0xff) - 128
        val vv = (v.get(vBase + (sx / 2) * vPix).toInt() and 0xff) - 128
        val c = 1192 * maxOf(yy, 0)
        val r = ((c + 1634 * vv) shr 10).coerceIn(0, 255)
        val g = ((c - 833 * vv - 400 * uu) shr 10).coerceIn(0, 255)
        val b = ((c + 2066 * uu) shr 10).coerceIn(0, 255)
        // Destination index after a clockwise rotation (same convention as
        // ImageProxy rotationDegrees: rotate the image by this to make it upright).
        val dst = when (rotation) {
          90 -> col * outW + (outW - 1 - row)
          180 -> (outH - 1 - row) * outW + (outW - 1 - col)
          270 -> (outH - 1 - col) * outW + row
          else -> row * outW + col
        }
        pixels[dst] = (0xff shl 24) or (r shl 16) or (g shl 8) or b
      }
    }
    return Bitmap.createBitmap(pixels, outW, outH, Bitmap.Config.ARGB_8888)
  }
}
