package com.margelo.nitro.nitroposeexercises

import android.graphics.ImageFormat
import android.media.Image

/**
 * Copies a YUV_420_888 [Image] into a packed NV21 array (Y plane, then
 * interleaved V/U), honouring the crop rect and each plane's row and pixel
 * stride. Used by replay mode only (docs/adr/0005-device-lab.md): decoded
 * video frames can have padded rows that ML Kit's fromMediaImage rejects.
 */
internal object YuvPacking {

  /** True when the luma rows are padded or the image is cropped. */
  fun isPadded(image: Image): Boolean {
    if (image.format != ImageFormat.YUV_420_888) return false
    val crop = image.cropRect
    return image.planes[0].rowStride != crop.width() ||
      crop.width() != image.width || crop.height() != image.height
  }

  fun toNv21(image: Image): ByteArray {
    val crop = image.cropRect
    val w = crop.width() and 1.inv() // even sizes for 4:2:0
    val h = crop.height() and 1.inv()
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
}
