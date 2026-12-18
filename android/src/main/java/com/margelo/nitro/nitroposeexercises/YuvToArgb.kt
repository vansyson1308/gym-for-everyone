package com.margelo.nitro.nitroposeexercises

import android.graphics.Bitmap
import android.media.Image
import android.os.SystemClock

/**
 * YUV_420_888 [Image] → upright ARGB_8888 [Bitmap] for MediaPipe Pose
 * Landmarker (docs/adr/0006-pose-detector.md). Camera frames and decoded
 * replay frames use this same class. The rotation is applied here, so
 * MediaPipe gets an upright image and its normalized landmarks are relative
 * to the upright frame, like ML Kit's after our width/height swap. The
 * formula follows the frame's range and matrix ([YuvCoeffs], ADR-0017);
 * callers pick the coefficients with [FrameColour].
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
  fun convertBulk(
    image: Image, rotation: Int, timings: StepTimings?, k: YuvCoeffs, avoid: Bitmap? = null,
    chroma: ChromaUpsampling = ChromaUpsampling.NEAREST,
  ): Bitmap {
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
    if (chroma == ChromaUpsampling.BILINEAR) {
      YuvMath.toArgbBilinear(
        yArr, yPlane.rowStride, yPlane.pixelStride,
        uArr, uPlane.rowStride, uPlane.pixelStride,
        vArr, vPlane.rowStride, vPlane.pixelStride,
        crop.left, crop.top, w, h, upright, k,
      )
    } else {
      YuvMath.toArgb(
        yArr, yPlane.rowStride, yPlane.pixelStride,
        uArr, uPlane.rowStride, uPlane.pixelStride,
        vArr, vPlane.rowStride, vPlane.pixelStride,
        crop.left, crop.top, w, h, upright, k,
      )
    }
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
  fun convertPerPixel(image: Image, rotation: Int, timings: StepTimings?, k: YuvCoeffs): Bitmap {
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
        pixels[YuvMath.rotatedIndex(row, col, outW, outH, rotation)] = YuvMath.pixel(
          y.get(yBase + sx * yPix).toInt() and 0xff,
          u.get(uBase + (sx / 2) * uPix).toInt() and 0xff,
          v.get(vBase + (sx / 2) * vPix).toInt() and 0xff,
          k,
        )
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
 * How the half-resolution chroma planes are brought to the luma size.
 * NEAREST is the app's converter (ADR-0017). BILINEAR is diagnostic only
 * (C2 app/web parity study, tools/device/parity): the 9:3:3:1 filter of
 * libyuv's ScaleRowUp2_Bilinear, which browsers use for I420 frames. It is
 * reached only from replay, for clip files whose name carries `.cbl.`.
 */
internal enum class ChromaUpsampling { NEAREST, BILINEAR }

/**
 * Fixed-point (x1024) YUV -> RGB coefficients of one range and matrix
 * (docs/adr/0017-frame-colour-range.md). The values are those of
 * tools/device/colourRange.ts `coeffs()`; colourRange.test.ts checks them.
 */
internal class YuvCoeffs(
  val y0: Int, val ys: Int, val rv: Int, val gu: Int, val gv: Int, val bu: Int,
  val label: String,
) {
  companion object {
    val BT601_LIMITED = YuvCoeffs(16, 1192, 1634, 401, 832, 2066, "bt601-limited")
    val BT709_LIMITED = YuvCoeffs(16, 1192, 1836, 218, 546, 2163, "bt709-limited")
    val BT2020_LIMITED = YuvCoeffs(16, 1192, 1719, 192, 666, 2193, "bt2020-limited")
    val BT601_FULL = YuvCoeffs(0, 1024, 1436, 352, 731, 1815, "bt601-full")
    val BT709_FULL = YuvCoeffs(0, 1024, 1613, 192, 479, 1900, "bt709-full")
    val BT2020_FULL = YuvCoeffs(0, 1024, 1510, 169, 585, 1927, "bt2020-full")

    /** MediaFormat KEY_COLOR_STANDARD: 1 BT.709, 6 BT.2020, else BT.601. */
    fun of(full: Boolean, standard: Int): YuvCoeffs = when (standard) {
      STANDARD_BT709 -> if (full) BT709_FULL else BT709_LIMITED
      STANDARD_BT2020 -> if (full) BT2020_FULL else BT2020_LIMITED
      else -> if (full) BT601_FULL else BT601_LIMITED
    }

    // MediaFormat constants (values from the Android reference, ADR-0017).
    const val RANGE_FULL = 1
    const val RANGE_LIMITED = 2
    const val STANDARD_BT709 = 1
    const val STANDARD_BT601_PAL = 2
    const val STANDARD_BT601_NTSC = 4
    const val STANDARD_BT2020 = 6
  }
}

/**
 * Rule (c) of ADR-0017 for frames with no declared range: hysteresis on the
 * mean, over the last [WINDOW] frames, of the share of sampled Y values
 * outside 16..235. Starts limited. Same as tools/device/colourRange.ts.
 */
internal class RangeRule(
  private val tLo: Double = T_LO,
  private val tHi: Double = T_HI,
) {
  private val window = ArrayDeque<Double>()
  private var sum = 0.0
  var full = false
    private set

  fun observe(share: Double): Boolean {
    window.addLast(share)
    sum += share
    if (window.size > WINDOW) sum -= window.removeFirst()
    if (tHi <= 0.0) {
      full = false
      return false
    }
    val m = sum / window.size
    if (!full && m >= tHi) full = true else if (full && m <= tLo) full = false
    return full
  }

  companion object {
    const val STEP = 4
    const val WINDOW = 30
    const val T_LO = 0.00466
    const val T_HI = 0.00932

    /** Share of Y samples (every [STEP] rows and columns of the crop) outside 16..235. */
    fun outShare(image: Image): Double {
      val crop = image.cropRect
      val p = image.planes[0]
      val y = p.buffer
      var n = 0
      var out = 0
      var row = 0
      while (row < crop.height()) {
        val base = (crop.top + row) * p.rowStride
        var col = 0
        while (col < crop.width()) {
          val v = y.get(base + (crop.left + col) * p.pixelStride).toInt() and 0xff
          if (v < 16 || v > 235) out++
          n++
          col += STEP
        }
        row += STEP
      }
      return if (n == 0) 0.0 else out.toDouble() / n
    }
  }
}

/**
 * Picks the coefficients of each frame (ADR-0017): the declared range and
 * matrix when there are some, else [RangeRule]. One instance per stream.
 * Replay passes the decoder's output format; the camera reads the frame's
 * dataspace (API 33+).
 */
internal class FrameColour {
  private val rule = RangeRule()
  /** How the last frame's range was chosen: "declared" or "rule". */
  var how = "declared"
    private set
  var last: YuvCoeffs = YuvCoeffs.BT601_LIMITED
    private set

  fun coeffs(image: Image, declaredRange: Int, declaredStandard: Int): YuvCoeffs {
    val full = when (declaredRange) {
      YuvCoeffs.RANGE_FULL -> { how = "declared"; true }
      YuvCoeffs.RANGE_LIMITED -> { how = "declared"; false }
      else -> { how = "rule"; rule.observe(RangeRule.outShare(image)) }
    }
    last = YuvCoeffs.of(full, declaredStandard)
    return last
  }

  /** Camera frames: range and matrix from [Image.getDataSpace] (0 = none). */
  fun coeffsForCamera(image: Image): YuvCoeffs {
    val (range, standard) = cameraDeclared(image)
    return coeffs(image, range, standard)
  }

  companion object {
    /** (KEY_COLOR_RANGE, KEY_COLOR_STANDARD) of a camera frame, -1 when unknown. */
    fun cameraDeclared(image: Image): Pair<Int, Int> {
      if (android.os.Build.VERSION.SDK_INT < 33) return Pair(-1, -1)
      return try {
        fromDataSpace(image.dataSpace)
      } catch (e: Throwable) {
        Pair(-1, -1)
      }
    }

    @androidx.annotation.RequiresApi(33)
    fun fromDataSpace(ds: Int): Pair<Int, Int> {
      if (ds == 0) return Pair(-1, -1)
      val range = when (android.hardware.DataSpace.getRange(ds)) {
        android.hardware.DataSpace.RANGE_FULL -> YuvCoeffs.RANGE_FULL
        android.hardware.DataSpace.RANGE_LIMITED -> YuvCoeffs.RANGE_LIMITED
        else -> -1
      }
      val standard = when (android.hardware.DataSpace.getStandard(ds)) {
        android.hardware.DataSpace.STANDARD_BT709 -> YuvCoeffs.STANDARD_BT709
        android.hardware.DataSpace.STANDARD_BT601_625,
        android.hardware.DataSpace.STANDARD_BT601_625_UNADJUSTED -> YuvCoeffs.STANDARD_BT601_PAL
        android.hardware.DataSpace.STANDARD_BT601_525,
        android.hardware.DataSpace.STANDARD_BT601_525_UNADJUSTED -> YuvCoeffs.STANDARD_BT601_NTSC
        android.hardware.DataSpace.STANDARD_BT2020,
        android.hardware.DataSpace.STANDARD_BT2020_CONSTANT_LUMINANCE -> YuvCoeffs.STANDARD_BT2020
        else -> -1
      }
      return Pair(range, standard)
    }
  }
}

/**
 * Pixel math of [YuvToArgb], free of Android types. Both converters use
 * [pixel], so they give the same pixels.
 */
internal object YuvMath {
  /** One pixel (nearest chroma) -> opaque ARGB; rounded fixed point, clamped. */
  fun pixel(y: Int, u: Int, v: Int, k: YuvCoeffs): Int {
    val c = k.ys * (y - k.y0) + 512
    val uu = u - 128
    val vv = v - 128
    var r = (c + k.rv * vv) shr 10
    var g = (c - k.gu * uu - k.gv * vv) shr 10
    var b = (c + k.bu * uu) shr 10
    r = if (r < 0) 0 else if (r > 255) 255 else r
    g = if (g < 0) 0 else if (g > 255) 255 else g
    b = if (b < 0) 0 else if (b > 255) 255 else b
    return (0xff shl 24) or (r shl 16) or (g shl 8) or b
  }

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
    out: IntArray, k: YuvCoeffs,
  ) {
    var o = 0
    for (row in 0 until h) {
      val sy = top + row
      val yBase = sy * yRow
      val uBase = (sy / 2) * uRow
      val vBase = (sy / 2) * vRow
      for (col in 0 until w) {
        val sx = left + col
        out[o++] = pixel(
          y[yBase + sx * yPix].toInt() and 0xff,
          u[uBase + (sx / 2) * uPix].toInt() and 0xff,
          v[vBase + (sx / 2) * vPix].toInt() and 0xff,
          k,
        )
      }
    }
  }

  /**
   * As [toArgb] with bilinear chroma (diagnostic, [ChromaUpsampling]): each
   * pixel's U and V are (9 near + 3 beside + 3 above/below + 1 diagonal + 8)
   * >> 4 of the four chroma samples around it, edges repeated. [left] and
   * [top] are even for every frame the decoder and the camera deliver.
   */
  fun toArgbBilinear(
    y: ByteArray, yRow: Int, yPix: Int,
    u: ByteArray, uRow: Int, uPix: Int,
    v: ByteArray, vRow: Int, vPix: Int,
    left: Int, top: Int, w: Int, h: Int,
    out: IntArray, k: YuvCoeffs,
  ) {
    val cLeft = left / 2
    val cTop = top / 2
    val cRight = (left + w - 1) / 2
    val cBottom = (top + h - 1) / 2
    var o = 0
    for (row in 0 until h) {
      val sy = top + row
      val yBase = sy * yRow
      val cy = sy / 2
      var cy2 = if ((sy and 1) == 1) cy + 1 else cy - 1
      if (cy2 < cTop) cy2 = cTop else if (cy2 > cBottom) cy2 = cBottom
      val uNear = cy * uRow
      val uFar = cy2 * uRow
      val vNear = cy * vRow
      val vFar = cy2 * vRow
      for (col in 0 until w) {
        val sx = left + col
        val cx = sx / 2
        var cx2 = if ((sx and 1) == 1) cx + 1 else cx - 1
        if (cx2 < cLeft) cx2 = cLeft else if (cx2 > cRight) cx2 = cRight
        val uu = (
          9 * (u[uNear + cx * uPix].toInt() and 0xff) +
            3 * (u[uNear + cx2 * uPix].toInt() and 0xff) +
            3 * (u[uFar + cx * uPix].toInt() and 0xff) +
            (u[uFar + cx2 * uPix].toInt() and 0xff) + 8
          ) shr 4
        val vv = (
          9 * (v[vNear + cx * vPix].toInt() and 0xff) +
            3 * (v[vNear + cx2 * vPix].toInt() and 0xff) +
            3 * (v[vFar + cx * vPix].toInt() and 0xff) +
            (v[vFar + cx2 * vPix].toInt() and 0xff) + 8
          ) shr 4
        out[o++] = pixel(y[yBase + sx * yPix].toInt() and 0xff, uu, vv, k)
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
