package com.margelo.nitro.nitroposeexercises

import android.graphics.Bitmap
import android.media.Image
import android.os.SystemClock

/**
 * YUV_420_888 [Image] → upright ARGB_8888 [Bitmap] for MediaPipe Pose
 * Landmarker (docs/adr/0006-pose-detector.md). Camera frames and decoded
 * replay frames use this same class. The rotation is applied here, so
 * MediaPipe gets an upright image and its normalized landmarks are relative
 * to the upright frame, like ML Kit's after our width/height swap. BT.601
 * limited range, as in [YuvPacking.toBitmap].
 *
 * Two converters with the same output pixels (R08, ADR-0006 round 2):
 * - [convertBulk]: copies each plane to a byte array in one call, converts
 *   from the arrays, then rotates in a second pass; the bitmap is reused.
 * - [convertPerPixel]: the R07 loop, which reads the plane buffers one byte
 *   at a time and allocates a new bitmap per frame. Kept only so real-phone
 *   runs can measure what the bulk path saves.
 *
 * Each step's time goes to [StepTimings] (copy, yuv, rotate, bitmap).
 *
 * Not thread-safe: one instance per detector. Two output bitmaps alternate,
 * so a frame MediaPipe may still hold (a LIVE_STREAM detection that outlived
 * its wait) is never overwritten by the next frame.
 */
internal class YuvToArgb {
  private var yArr = ByteArray(0)
  private var uArr = ByteArray(0)
  private var vArr = ByteArray(0)
  private var upright = IntArray(0)
  private var rotated = IntArray(0)
  private val bitmaps = arrayOfNulls<Bitmap>(2)
  private var next = 0

  /** Output size for a crop of [w]x[h] rotated by [rotation] degrees. */
  fun outputSize(w: Int, h: Int, rotation: Int): Pair<Int, Int> =
    if (rotation == 90 || rotation == 270) Pair(h, w) else Pair(w, h)

  /**
   * [avoid]: a bitmap of this converter still in use elsewhere (the camera
   * worker's current detection, R10); the other one of the pair is written.
   */
  fun convertBulk(image: Image, rotation: Int, timings: StepTimings?, avoid: Bitmap? = null): Bitmap {
    val crop = image.cropRect
    val w = crop.width()
    val h = crop.height()
    val (outW, outH) = outputSize(w, h, rotation)
    var t = SystemClock.elapsedRealtimeNanos()

    val (yPlane, uPlane, vPlane) = image.planes
    yArr = copyPlane(yPlane, yArr)
    uArr = copyPlane(uPlane, uArr)
    vArr = copyPlane(vPlane, vArr)
    t = lap(timings, "copy", t)

    if (upright.size != w * h) upright = IntArray(w * h)
    YuvMath.toArgb(
      yArr, yPlane.rowStride, yPlane.pixelStride,
      uArr, uPlane.rowStride, uPlane.pixelStride,
      vArr, vPlane.rowStride, vPlane.pixelStride,
      crop.left, crop.top, w, h, upright,
    )
    t = lap(timings, "yuv", t)

    val pixels = if (rotation == 0) {
      upright
    } else {
      if (rotated.size != w * h) rotated = IntArray(w * h)
      YuvMath.rotate(upright, w, h, rotation, rotated)
      rotated
    }
    t = lap(timings, "rotate", t)

    if (avoid != null && bitmaps[next] === avoid) next = 1 - next
    var bmp = bitmaps[next]
    if (bmp == null || bmp.width != outW || bmp.height != outH) {
      bmp?.recycle()
      bmp = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888)
      bitmaps[next] = bmp
    }
    next = 1 - next
    bmp!!.setPixels(pixels, 0, outW, 0, 0, outW, outH)
    lap(timings, "bitmap", t)
    return bmp
  }

  /** The R07 converter (see the class comment); rotation is inside "yuv". */
  fun convertPerPixel(image: Image, rotation: Int, timings: StepTimings?): Bitmap {
    val crop = image.cropRect
    val w = crop.width()
    val h = crop.height()
    val (outW, outH) = outputSize(w, h, rotation)
    var t = SystemClock.elapsedRealtimeNanos()
    if (rotated.size != w * h) rotated = IntArray(w * h)
    val pixels = rotated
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
        pixels[YuvMath.rotatedIndex(row, col, outW, outH, rotation)] =
          (0xff shl 24) or (r shl 16) or (g shl 8) or b
      }
    }
    t = lap(timings, "yuv", t)
    val bmp = Bitmap.createBitmap(pixels, outW, outH, Bitmap.Config.ARGB_8888)
    lap(timings, "bitmap", t)
    return bmp
  }

  private fun copyPlane(plane: Image.Plane, reuse: ByteArray): ByteArray {
    // duplicate(): own position, the Image's buffer is left untouched.
    val buf = plane.buffer.duplicate()
    buf.rewind()
    val n = buf.remaining()
    val arr = if (reuse.size >= n) reuse else ByteArray(n)
    buf.get(arr, 0, n)
    return arr
  }

  companion object {
    /** Records the time since [t] under [step]; returns the new start. */
    fun lap(timings: StepTimings?, step: String, t: Long): Long {
      val now = SystemClock.elapsedRealtimeNanos()
      timings?.record(step, (now - t) / 1_000_000.0)
      return now
    }
  }
}

/**
 * Pixel math of [YuvToArgb], free of Android types. Same formulas as the R07
 * per-pixel loop, so both converters give the same pixels.
 */
internal object YuvMath {
  /**
   * Destination index after a clockwise rotation (same convention as
   * ImageProxy rotationDegrees: rotate the image by this to make it upright).
   * [outW]x[outH] is the rotated size.
   */
  fun rotatedIndex(row: Int, col: Int, outW: Int, outH: Int, rotation: Int): Int =
    when (rotation) {
      90 -> col * outW + (outW - 1 - row)
      180 -> (outH - 1 - row) * outW + (outW - 1 - col)
      270 -> (outH - 1 - col) * outW + row
      else -> row * outW + col
    }

  /** YUV planes (copied to arrays) → ARGB, unrotated, [w]x[h] into [out]. */
  fun toArgb(
    y: ByteArray, yRow: Int, yPix: Int,
    u: ByteArray, uRow: Int, uPix: Int,
    v: ByteArray, vRow: Int, vPix: Int,
    left: Int, top: Int, w: Int, h: Int,
    out: IntArray,
  ) {
    var o = 0
    for (row in 0 until h) {
      val sy = top + row
      val yBase = sy * yRow
      val uBase = (sy / 2) * uRow
      val vBase = (sy / 2) * vRow
      for (col in 0 until w) {
        val sx = left + col
        val yy = (y[yBase + sx * yPix].toInt() and 0xff) - 16
        val uu = (u[uBase + (sx / 2) * uPix].toInt() and 0xff) - 128
        val vv = (v[vBase + (sx / 2) * vPix].toInt() and 0xff) - 128
        val c = 1192 * (if (yy > 0) yy else 0)
        var r = (c + 1634 * vv) shr 10
        var g = (c - 833 * vv - 400 * uu) shr 10
        var b = (c + 2066 * uu) shr 10
        r = if (r < 0) 0 else if (r > 255) 255 else r
        g = if (g < 0) 0 else if (g > 255) 255 else g
        b = if (b < 0) 0 else if (b > 255) 255 else b
        out[o++] = (0xff shl 24) or (r shl 16) or (g shl 8) or b
      }
    }
  }

  /** Rotates [src] ([w]x[h], row-major) clockwise by [rotation] into [dst]. */
  fun rotate(src: IntArray, w: Int, h: Int, rotation: Int, dst: IntArray) {
    val outW = if (rotation == 90 || rotation == 270) h else w
    val outH = if (rotation == 90 || rotation == 270) w else h
    var i = 0
    for (row in 0 until h) {
      for (col in 0 until w) {
        dst[rotatedIndex(row, col, outW, outH, rotation)] = src[i++]
      }
    }
  }
}
