package com.margelo.nitro.nitroposeexercises

import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.os.SystemClock
import android.util.Log
import java.io.Closeable
import java.io.File

/**
 * Decodes an MP4 into YUV_420_888 [Image]s for replay mode
 * (docs/adr/0005-device-lab.md, MT-3). Uses MediaExtractor + MediaCodec in
 * ByteBuffer mode with COLOR_FormatYUV420Flexible, so
 * [MediaCodec.getOutputImage] returns the same image format the camera
 * delivers to ML Kit. No frame is kept after [release]; nothing is written.
 *
 * Thread-safe (R23): every call takes [lock], so [next] and [close] never
 * overlap; [close] ends a [next] that is still decoding, and [next] after
 * [close] returns null (the end) instead of touching a released codec. A
 * frame that is out when [close] runs is no longer readable, so whoever
 * reads frames on another thread keeps its own lock (NitroPoseExercises
 * replayLock).
 *
 * Survives the death of the codec (R23): the platform's decoder is another
 * process, and on the emulator it crashed once in a replay ("Codec2
 * component c2.goldfish.h264.decoder died", SIGSEGV in
 * C2GoldfishAvcDec::removePts, 23/12/2026); every later call then throws
 * "Invalid to call at Released state". [next] opens a new codec, decodes the
 * clip again up to the last frame it gave out, checks that frame's time and
 * goes on. Logged as [RESTART_LOG], at most [MAX_RESTARTS] times per clip,
 * then the error is thrown: a clip is never cut short silently.
 */
internal class ReplayDecoder(path: String) : Closeable {

  class Decoded(
    val image: Image,
    val bufferIndex: Int,
    val index: Int,
    val ptsUs: Long,
    val decodeMs: Double,
    /** The codec instance that owns the buffer ([generation]). */
    internal val generation: Int = 0,
  )

  private val lock = Any()
  /** Set before [close] waits for [lock], so a running [next] ends early. */
  @Volatile private var closing = false
  private var closed = false

  private val extractor = MediaExtractor()
  private val mime: String
  private val codecFormat: MediaFormat
  private var codec: MediaCodec
  private var generation = 0
  private var restarts = 0
  private var inputDone = false
  private var outputDone = false
  /** Frames this codec instance has decoded. */
  private var decodedCount = 0
  /** Frames given to the caller, and the time of the last one. */
  private var returnedCount = 0
  private var lastPtsUs = -1L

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
    mime = format.getString(MediaFormat.KEY_MIME)!!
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
    codecFormat = format
    codec = try {
      createCodec()
    } catch (e: Exception) {
      extractor.release()
      throw e
    }
  }

  /**
   * After a crash the platform starts the decoder process again; until then
   * no codec can be created, so try for a few seconds.
   */
  private fun createCodec(): MediaCodec {
    var attempt = 1
    while (true) {
      try {
        return startCodec()
      } catch (e: Exception) {
        if (closing || attempt++ >= CREATE_ATTEMPTS) throw e
        Thread.sleep(CREATE_RETRY_MS)
      }
    }
  }

  private fun startCodec(): MediaCodec {
    val c = MediaCodec.createDecoderByType(mime)
    try {
      c.configure(codecFormat, null, null, 0)
      c.start()
    } catch (e: Exception) {
      c.release()
      throw e
    }
    return c
  }

  /** The next decoded frame, or null at the end of the video or after [close]. */
  fun next(): Decoded? {
    synchronized(lock) {
      while (!closing) {
        try {
          return nextNew()
        } catch (e: IllegalStateException) {
          // MediaCodec.CodecException is one too. close() cannot have
          // released the codec here (it waits for the lock): the codec died.
          if (!closing) restart(e)
        }
      }
      return null
    }
  }

  /** [decode], past the frames the caller already had before a restart. */
  private fun nextNew(): Decoded? {
    while (true) {
      val d = decode()
      if (d == null) {
        check(closing || decodedCount >= returnedCount) {
          "replay decoder: $decodedCount frames after a restart, $returnedCount before"
        }
        return null
      }
      if (d.index >= returnedCount) {
        returnedCount = d.index + 1
        lastPtsUs = d.ptsUs
        return d
      }
      val same = d.index < returnedCount - 1 || d.ptsUs == lastPtsUs
      release(d)
      check(same) { "replay decoder: frame ${d.index} at ${d.ptsUs} us after a restart, $lastPtsUs us before" }
    }
  }

  /** A new codec at the start of the clip; [nextNew] skips to the frame due. */
  private fun restart(cause: IllegalStateException) {
    if (restarts >= MAX_RESTARTS) throw cause
    restarts++
    Log.w(TAG, "$RESTART_LOG $restarts after frame ${returnedCount - 1}: $cause")
    stopCodec()
    generation++
    codec = try {
      createCodec()
    } catch (e: Exception) {
      if (closing) return
      throw cause
    }
    extractor.seekTo(0L, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
    inputDone = false
    outputDone = false
    decodedCount = 0
  }

  /** The next frame of the running codec, null at the end or when closing. */
  private fun decode(): Decoded? {
    val start = SystemClock.elapsedRealtimeNanos()
    val bufferInfo = MediaCodec.BufferInfo()
    var idleLoops = 0
    while (!outputDone && !closing) {
      if (!inputDone) {
        val inIndex = codec.dequeueInputBuffer(DEQUEUE_TIMEOUT_US)
        if (inIndex >= 0) {
          val buffer = codec.getInputBuffer(inIndex) ?: throw IllegalStateException("no input buffer $inIndex")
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
          return Decoded(image, outIndex, decodedCount++, bufferInfo.presentationTimeUs, decodeMs, generation)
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
    val f = outputFormat()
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
    val f = outputFormat()
    val range = f?.let { intKey(it, MediaFormat.KEY_COLOR_RANGE) } ?: -1
    val standard = f?.let { intKey(it, MediaFormat.KEY_COLOR_STANDARD) } ?: -1
    return Pair(
      if (range > 0) range else trackColour.first,
      if (standard > 0) standard else trackColour.second,
    )
  }

  private fun outputFormat(): MediaFormat? = synchronized(lock) {
    if (closed) null else try { codec.outputFormat } catch (e: Exception) { null }
  }

  /** Returns the frame's buffer to the codec; the Image is invalid afterwards. */
  fun release(decoded: Decoded) {
    synchronized(lock) {
      decoded.image.close()
      if (closed || decoded.generation != generation) return
      try {
        codec.releaseOutputBuffer(decoded.bufferIndex, false)
      } catch (e: IllegalStateException) {
        // The codec died while the frame was out: the next next() restarts it.
      }
    }
  }

  /** Waits for a running [next], which ends at once. Again: does nothing. */
  override fun close() {
    closing = true
    synchronized(lock) {
      if (closed) return
      closed = true
      stopCodec()
      extractor.release()
    }
  }

  private fun stopCodec() {
    try { codec.stop() } catch (e: Exception) {}
    codec.release()
  }

  companion object {
    private fun intKey(f: MediaFormat, k: String): Int =
      try { if (f.containsKey(k)) f.getInteger(k) else -1 } catch (e: Exception) { -1 }

    private const val TAG = "NitroPoseExercises"
    /** tools/device/replay.sh counts these lines. */
    private const val RESTART_LOG = "replay decoder died, restart"
    private const val MAX_RESTARTS = 3
    private const val CREATE_ATTEMPTS = 10
    private const val CREATE_RETRY_MS = 500L
    private const val DEQUEUE_TIMEOUT_US = 10_000L
    private const val MAX_IDLE_LOOPS = 500
  }
}
