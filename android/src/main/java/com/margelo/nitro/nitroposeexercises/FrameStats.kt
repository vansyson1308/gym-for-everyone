package com.margelo.nitro.nitroposeexercises

import android.graphics.Bitmap
import android.media.Image
import android.util.Log
import java.io.File

/**
 * Per-frame image statistics of replay frames (R13 part E b, report only).
 * For the clips named in the device-lab file `frame-stats.txt` (pushed by
 * tools/device/replay.sh for the first run only), one logcat line per frame:
 * integer sums and histograms of the decoder's Y plane (before any
 * conversion) and of the ARGB bitmap MediaPipe is given. No pixel leaves
 * the phone; the formulas are those of apps/web-demo/src/lib/frameStats.ts,
 * so the line compares exactly with the browser and the ffmpeg reference.
 *
 * Luma of an RGB pixel: (77 R + 150 G + 29 B + 128) >> 8.
 */
internal object FrameStats {
  private const val TAG = "GFE_FRAMESTATS"
  private const val LIST = "frame-stats.txt"

  /** True when [path]'s file name is listed in its folder's frame-stats.txt. */
  fun wanted(path: String): Boolean = try {
    val f = File(path)
    val list = File(f.parentFile, LIST)
    list.isFile && list.readLines().any { it.trim() == f.name }
  } catch (e: Exception) {
    false
  }

  private fun levelAt(h: IntArray, n: Int, q: Double): Int {
    val target = Math.ceil(q * n).toLong()
    var acc = 0L
    for (l in 0 until 256) {
      acc += h[l]
      if (acc >= target && acc > 0) return l
    }
    return 255
  }

  private fun bins16(h: IntArray): String {
    val b = IntArray(16)
    for (l in 0 until 256) b[l shr 4] += h[l]
    return b.joinToString(",", "[", "]")
  }

  private fun pct(h: IntArray, n: Int): String =
    "[${levelAt(h, n, 0.05)},${levelAt(h, n, 0.5)},${levelAt(h, n, 0.95)}]"

  /** Y plane over the crop, and the sums of U and V over the crop's chroma. */
  private fun yuv(image: Image): String {
    val crop = image.cropRect
    val w = crop.width()
    val h = crop.height()
    val (yp, up, vp) = image.planes
    val y = yp.buffer.duplicate().apply { rewind() }
    val hist = IntArray(256)
    var sum = 0L
    for (row in 0 until h) {
      val base = (crop.top + row) * yp.rowStride
      for (col in 0 until w) {
        val v = y.get(base + (crop.left + col) * yp.pixelStride).toInt() and 0xff
        hist[v]++
        sum += v
      }
    }
    var u16 = 0
    for (l in 0 until 16) u16 += hist[l]
    val u = up.buffer.duplicate().apply { rewind() }
    val v = vp.buffer.duplicate().apply { rewind() }
    var su = 0L
    var sv = 0L
    var nc = 0
    for (row in 0 until h / 2) {
      val sy = crop.top / 2 + row
      for (col in 0 until w / 2) {
        val sx = crop.left / 2 + col
        su += u.get(sy * up.rowStride + sx * up.pixelStride).toInt() and 0xff
        sv += v.get(sy * vp.rowStride + sx * vp.pixelStride).toInt() and 0xff
        nc++
      }
    }
    val n = w * h
    return "\"y\":{\"n\":$n,\"sum\":$sum,\"hist\":${bins16(hist)},\"u16\":$u16,\"pct\":${pct(hist, n)}}," +
      "\"uv\":[$su,$sv,$nc]"
  }

  private fun rgb(bitmap: Bitmap): String {
    val w = bitmap.width
    val h = bitmap.height
    val px = IntArray(w * h)
    bitmap.getPixels(px, 0, w, 0, 0, w, h)
    val hist = IntArray(256)
    var sl = 0L
    var sr = 0L
    var sg = 0L
    var sb = 0L
    for (p in px) {
      val r = (p shr 16) and 0xff
      val g = (p shr 8) and 0xff
      val b = p and 0xff
      val l = (77 * r + 150 * g + 29 * b + 128) shr 8
      hist[l]++
      sl += l
      sr += r
      sg += g
      sb += b
    }
    val n = w * h
    return "\"w\":$w,\"h\":$h,\"rgb\":{\"n\":$n,\"sum\":[$sl,$sr,$sg,$sb],\"hist\":${bins16(hist)}," +
      "\"black\":${hist[0]},\"pct\":${pct(hist, n)}}"
  }

  /**
   * Logs one frame: [image] is the decoded frame, [bitmap] what MediaPipe
   * got from it. [open] numbers the openReplay calls of this app process.
   */
  fun log(
    file: String, open: Int, index: Int, tMs: Long, variant: String,
    fmt: String, image: Image, bitmap: Bitmap, extra: String = "",
  ) {
    try {
      Log.i(
        TAG,
        "{\"file\":\"$file\",\"leg\":\"android\",\"open\":$open,\"variant\":\"$variant\"," +
          "\"fmt\":$fmt,\"i\":$index,\"t\":$tMs,${rgb(bitmap)},${yuv(image)}$extra}",
      )
    } catch (e: Exception) {
      Log.w(TAG, "frame stats failed: $e")
    }
  }
}
