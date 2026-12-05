package com.margelo.nitro.nitroposeexercises

import android.graphics.Bitmap
import android.graphics.ImageFormat
import android.media.Image

/**
 * Copies a YUV_420_888 [Image] into a packed NV21 array (Y plane, then
 * interleaved V/U), honouring the crop rect and each plane's row and pixel
 * stride. Used by replay mode only (docs/adr/0005-device-lab.md): decoded
 * video frames can have padded rows that ML Kit's fromMediaImage rejects.
 */
internal object YuvPacking {

  /**
   * True when ML Kit's fromMediaImage is known to fail on this layout: padded
   * or cropped luma rows, or a width that is not a multiple of 4. Seen on the
   * emulator with 810x1440 video: ML Kit converts to RGB with 4-byte aligned
   * rows (810 * 3 = 2430 -> 2432) and then rejects the buffer
   * ("The size of the buffer should be: 3502080 but is 3499200").
   */
  fun needsPacking(image: Image): Boolean {
    if (image.format != ImageFormat.YUV_420_888) return false
    val crop = image.cropRect
    return image.planes[0].rowStride != crop.width() ||
      crop.width() != image.width || crop.height() != image.height ||
      crop.width() % 4 != 0
  }

  /** Packed width: rounded down to a multiple of 4 (see [needsPacking]). */
  fun packedWidth(cropWidth: Int): Int = cropWidth and 3.inv()

  fun toNv21(image: Image): ByteArray {
    val crop = image.cropRect
    val w = packedWidth(crop.width())
    val h = crop.height() and 1.inv() // even for 4:2:0
    val out = ByteArray(w * h + 2 * (w / 2) * (h / 2))
    val (yPlane, uPlane, vPlane) = image.planes

    val y = yPlane.buffer
    var o = 0
    for (row in 0 until h) {
      val base = (crop.top + row) * yPlane.rowStride + crop.left * yPlane.pixelStride
      for (col in 0 until w) {
        out[o++] = y.get(base + col * yPlane.pixelStride)
      }
    }
    val u = uPlane.buffer
    val v = vPlane.buffer
    for (row in 0 until h / 2) {
      val uBase = (crop.top / 2 + row) * uPlane.rowStride + (crop.left / 2) * uPlane.pixelStride
      val vBase = (crop.top / 2 + row) * vPlane.rowStride + (crop.left / 2) * vPlane.pixelStride
      for (col in 0 until w / 2) {
        out[o++] = v.get(vBase + col * vPlane.pixelStride)
        out[o++] = u.get(uBase + col * uPlane.pixelStride)
      }
    }
    return out
  }

  /**
   * Last-resort replay input: packed NV21 converted to an ARGB bitmap
   * (BT.601 limited range). Slow, but ML Kit's bitmap path accepts any size.
   */
  fun toBitmap(image: Image): Bitmap {
    val crop = image.cropRect
    val w = packedWidth(crop.width())
    val h = crop.height() and 1.inv()
    val nv21 = toNv21(image)
    val argb = IntArray(w * h)
    val uvStart = w * h
    for (row in 0 until h) {
      val uvRow = uvStart + (row / 2) * w
      for (col in 0 until w) {
        val yy = (nv21[row * w + col].toInt() and 0xff) - 16
        val uvi = uvRow + (col and 1.inv())
        val vv = (nv21[uvi].toInt() and 0xff) - 128
        val uu = (nv21[uvi + 1].toInt() and 0xff) - 128
        val c = 1192 * maxOf(yy, 0)
        val r = ((c + 1634 * vv) shr 10).coerceIn(0, 255)
        val g = ((c - 833 * vv - 400 * uu) shr 10).coerceIn(0, 255)
        val b = ((c + 2066 * uu) shr 10).coerceIn(0, 255)
        argb[row * w + col] = (0xff shl 24) or (r shl 16) or (g shl 8) or b
      }
    }
    return Bitmap.createBitmap(argb, w, h, Bitmap.Config.ARGB_8888)
  }
}
