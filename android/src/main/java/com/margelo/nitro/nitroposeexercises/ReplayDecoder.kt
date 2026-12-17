package com.margelo.nitro.nitroposeexercises

import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.os.SystemClock
import java.io.Closeable
import java.io.File

/**
 * Decodes an MP4 into YUV_420_888 [Image]s for replay mode
 * (docs/adr/0005-device-lab.md, MT-3). Uses MediaExtractor + MediaCodec in
 * ByteBuffer mode with COLOR_FormatYUV420Flexible, so
 * [MediaCodec.getOutputImage] returns the same image format the camera
 * delivers to ML Kit. No frame is kept after [release]; nothing is written.
 *
 * Not thread-safe: the caller serialises calls.
 */
internal class ReplayDecoder(path: String) : Closeable {

  class Decoded(
    val image: Image,
    val bufferIndex: Int,
    val index: Int,
    val ptsUs: Long,
    val decodeMs: Double,
  )

  private val extractor = MediaExtractor()
  private val codec: MediaCodec
  private var inputDone = false
  private var outputDone = false
  private var decodedCount = 0

  /** The container's (KEY_COLOR_RANGE, KEY_COLOR_STANDARD), -1 when unset. */
  private val trackColour: Pair<Int, Int>

  /** Rotation stored in the container (applied by the detector, not here). */
  val rotation: Int
  val info: ReplayInfo

  init {
    require(File(path).isFile) { "Replay file not found: $path" }
    extractor.setDataSource(path)
    val track = (0 until extractor.trackCount).firstOrNull { i ->
      extractor.getTrackFormat(i).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true
    } ?: run {
      extractor.release()
      throw IllegalArgumentException("No video track in $path")
    }
    extractor.selectTrack(track)
    val format = extractor.getTrackFormat(track)
    val mime = format.getString(MediaFormat.KEY_MIME)!!
    trackColour = Pair(intKey(format, MediaFormat.KEY_COLOR_RANGE), intKey(format, MediaFormat.KEY_COLOR_STANDARD))

    val meta = MediaMetadataRetriever()
    rotation = try {
      meta.setDataSource(path)
      meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
    } catch (e: Exception) {
      0
    } finally {
      meta.release()
    }

    val w = format.getInteger(MediaFormat.KEY_WIDTH)
    val h = format.getInteger(MediaFormat.KEY_HEIGHT)
    val rotated = rotation == 90 || rotation == 270
    val durationUs = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L
    val fps = if (format.containsKey(MediaFormat.KEY_FRAME_RATE)) {
      try { format.getInteger(MediaFormat.KEY_FRAME_RATE).toDouble() } catch (e: ClassCastException) {
        format.getFloat(MediaFormat.KEY_FRAME_RATE).toDouble()
      }
    } else 0.0
    info = ReplayInfo(
      path = path,
      durationMs = durationUs / 1000.0,
      width = (if (rotated) h else w).toDouble(),
      height = (if (rotated) w else h).toDouble(),
      rotation = rotation.toDouble(),
      fps = fps,
    )

    format.setInteger(
      MediaFormat.KEY_COLOR_FORMAT,
      MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible,
    )
    codec = MediaCodec.createDecoderByType(mime)
    codec.configure(format, null, null, 0)
    codec.start()
  }

  /** The next decoded frame, or null at the end of the video. */
  fun next(): Decoded? {
    val start = SystemClock.elapsedRealtimeNanos()
    val bufferInfo = MediaCodec.BufferInfo()
    var idleLoops = 0
    while (!outputDone) {
      if (!inputDone) {
        val inIndex = codec.dequeueInputBuffer(DEQUEUE_TIMEOUT_US)
        if (inIndex >= 0) {
          val buffer = codec.getInputBuffer(inIndex)!!
          val size = extractor.readSampleData(buffer, 0)
          if (size < 0) {
            codec.queueInputBuffer(inIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            inputDone = true
          } else {
            codec.queueInputBuffer(inIndex, 0, size, extractor.sampleTime, 0)
            extractor.advance()
          }
        }
      }
      val outIndex = codec.dequeueOutputBuffer(bufferInfo, DEQUEUE_TIMEOUT_US)
      if (outIndex >= 0) {
        if (bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
        val image = if (bufferInfo.size > 0) codec.getOutputImage(outIndex) else null
        if (image != null) {
          val decodeMs = (SystemClock.elapsedRealtimeNanos() - start) / 1_000_000.0
          return Decoded(image, outIndex, decodedCount++, bufferInfo.presentationTimeUs, decodeMs)
        }
        codec.releaseOutputBuffer(outIndex, false)
      } else if (inputDone && ++idleLoops > MAX_IDLE_LOOPS) {
        // The decoder never signalled end of stream: stop rather than spin.
        outputDone = true
      }
    }
    return null
  }

  /**
   * The decoder's output color keys as JSON (R13 part E b): KEY_COLOR_RANGE,
   * KEY_COLOR_STANDARD, KEY_COLOR_TRANSFER, -1 when the codec does not set one.
   */
  fun colorFormat(): String {
    val f = try { codec.outputFormat } catch (e: Exception) { null }
    fun key(k: String): Int = if (f != null && f.containsKey(k)) f.getInteger(k) else -1
    return "{\"range\":${key(MediaFormat.KEY_COLOR_RANGE)}," +
      "\"standard\":${key(MediaFormat.KEY_COLOR_STANDARD)}," +
      "\"transfer\":${key(MediaFormat.KEY_COLOR_TRANSFER)}}"
  }

  /**
   * (KEY_COLOR_RANGE, KEY_COLOR_STANDARD) of the frames (ADR-0017): the
   * decoder's output format, else the container's track format, each key on
   * its own; -1 when neither says.
   */
  fun declaredColour(): Pair<Int, Int> {
    val f = try { codec.outputFormat } catch (e: Exception) { null }
    val range = f?.let { intKey(it, MediaFormat.KEY_COLOR_RANGE) } ?: -1
    val standard = f?.let { intKey(it, MediaFormat.KEY_COLOR_STANDARD) } ?: -1
    return Pair(
      if (range > 0) range else trackColour.first,
      if (standard > 0) standard else trackColour.second,
    )
  }

  /** Returns the frame's buffer to the codec; the Image is invalid afterwards. */
  fun release(decoded: Decoded) {
    decoded.image.close()
    codec.releaseOutputBuffer(decoded.bufferIndex, false)
  }

  override fun close() {
    try { codec.stop() } catch (e: Exception) {}
    codec.release()
    extractor.release()
  }

  companion object {
    private fun intKey(f: MediaFormat, k: String): Int =
      try { if (f.containsKey(k)) f.getInteger(k) else -1 } catch (e: Exception) { -1 }

    private const val DEQUEUE_TIMEOUT_US = 10_000L
    private const val MAX_IDLE_LOOPS = 500
  }
}
