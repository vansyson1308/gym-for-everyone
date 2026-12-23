package com.margelo.nitro.nitroposeexercises

import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.os.ParcelFileDescriptor
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.util.Random
import java.util.concurrent.atomic.AtomicReference
import kotlin.concurrent.thread
import org.junit.AfterClass
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.BeforeClass
import org.junit.Test
import org.junit.runner.RunWith

/**
 * ReplayDecoder on the real MediaCodec (R23): opened, read and closed many
 * times, closed while next() runs, and its decoder process killed in the
 * middle of a clip. Run by tools/device/replay-decoder-test.sh in device.yml.
 *
 * The clip is made here, grey frames whose brightness says their number, so
 * no video is stored in the repository.
 */
@RunWith(AndroidJUnit4::class)
class ReplayDecoderTest {

  @Test
  fun opensReadsAndClosesManyTimes() {
    repeat(LOOPS) { i ->
      val decoder = ReplayDecoder(clip.path)
      // Nothing, a few frames, or (every 20th) the whole clip and its end.
      val wanted = if (i % 20 == 0) Int.MAX_VALUE else i % 7
      var n = 0
      while (n < wanted) {
        val d = decoder.next() ?: break
        assertEquals("loop $i", n, d.index)
        decoder.release(d)
        n++
      }
      if (wanted == Int.MAX_VALUE) assertEquals("loop $i", FRAMES, n)
      decoder.close()
      assertNull("loop $i: next() after close()", decoder.next())
      decoder.close()
    }
  }

  @Test
  fun closesWhileNextRuns() {
    val random = Random(23)
    var whileReading = 0
    repeat(LOOPS) { i ->
      val decoder = ReplayDecoder(clip.path)
      val failure = AtomicReference<Throwable?>(null)
      var frames = 0
      val reader = thread(name = "reader-$i") {
        try {
          while (true) {
            val d = decoder.next() ?: break
            decoder.release(d)
            frames++
          }
          assertNull(decoder.next())
        } catch (e: Throwable) {
          failure.set(e)
        }
      }
      Thread.sleep(random.nextInt(25).toLong())
      decoder.close()
      reader.join(JOIN_MS)
      assertTrue("loop $i: next() still runs ${JOIN_MS} ms after close()", !reader.isAlive)
      failure.get()?.let { throw AssertionError("loop $i, after $frames frames", it) }
      if (frames < FRAMES) whileReading++
    }
    Log.i(TAG, "closed while reading: $whileReading of $LOOPS")
    assertTrue("closed while next() ran only $whileReading times", whileReading >= LOOPS / 2)
  }

  /** What stopped device-replay on main on 23/12/2026 (shard 10). */
  @Test
  fun readsOnWhenTheDecoderProcessDies() {
    val service = shell("su 0 pidof $DECODER_SERVICE")
    assumeTrue("not the emulator's decoder ($DECODER_SERVICE)", service.isNotEmpty())
    val whole = read { }
    assertEquals(FRAMES, whole.size)

    var pid = service
    val killed = read { index ->
      if (index == 20 || index == 60) {
        shell("su 0 kill -11 $pid")
        pid = newPid(pid)
      }
    }
    assertNotEquals("the decoder process was not killed", service, pid)
    // The same frames, once each, in order.
    assertEquals(whole, killed)
  }

  /** (time, brightness) of every frame; [afterFrame] runs between frames. */
  private fun read(afterFrame: (Int) -> Unit): List<String> {
    val out = mutableListOf<String>()
    ReplayDecoder(clip.path).use { decoder ->
      while (true) {
        val d = decoder.next() ?: break
        out.add("${d.index}: ${d.ptsUs} us, luma ${luma(d.image)}")
        decoder.release(d)
        afterFrame(d.index)
      }
    }
    return out
  }

  private fun luma(image: Image): Int {
    val y = image.planes[0]
    return y.buffer.get(y.rowStride * (image.height / 2) + image.width / 2).toInt() and 0xff
  }

  private fun newPid(old: String): String {
    repeat(100) {
      val pid = shell("su 0 pidof $DECODER_SERVICE")
      if (pid.isNotEmpty() && pid != old) return pid
      Thread.sleep(100)
    }
    throw AssertionError("$DECODER_SERVICE did not come back")
  }

  private fun shell(command: String): String {
    val fd = InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand(command)
    return ParcelFileDescriptor.AutoCloseInputStream(fd).use { it.readBytes().decodeToString().trim() }
  }

  companion object {
    private const val TAG = "ReplayDecoderTest"
    private const val LOOPS = 300
    private const val FRAMES = 90
    private const val JOIN_MS = 5_000L
    private const val DECODER_SERVICE = "android.hardware.media.c2@1.0-service-goldfish"
    private lateinit var clip: File

    @BeforeClass
    @JvmStatic
    fun makeClip() {
      clip = File(InstrumentationRegistry.getInstrumentation().targetContext.cacheDir, "decoder-test.mp4")
      encode(clip)
    }

    @AfterClass
    @JvmStatic
    fun deleteClip() {
      clip.delete()
    }

    private fun encode(file: File) {
      val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, 640, 360)
      format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
      format.setInteger(MediaFormat.KEY_BIT_RATE, 1_000_000)
      format.setInteger(MediaFormat.KEY_FRAME_RATE, 30)
      format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
      val encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
      encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      encoder.start()
      val muxer = MediaMuxer(file.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
      val info = MediaCodec.BufferInfo()
      var track = -1
      var sent = 0
      var ended = false
      while (!ended) {
        if (sent <= FRAMES) {
          val i = encoder.dequeueInputBuffer(10_000)
          if (i >= 0) {
            val ptsUs = sent * 1_000_000L / 30
            if (sent == FRAMES) {
              encoder.queueInputBuffer(i, 0, 0, ptsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            } else {
              fill(encoder.getInputImage(i)!!, 30 + 2 * sent)
              encoder.queueInputBuffer(i, 0, 640 * 360 * 3 / 2, ptsUs, 0)
            }
            sent++
          }
        }
        val o = encoder.dequeueOutputBuffer(info, 10_000)
        if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          track = muxer.addTrack(encoder.outputFormat)
          muxer.start()
        } else if (o >= 0) {
          val config = info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0
          if (!config && info.size > 0) muxer.writeSampleData(track, encoder.getOutputBuffer(o)!!, info)
          encoder.releaseOutputBuffer(o, false)
          ended = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
        }
      }
      encoder.stop()
      encoder.release()
      muxer.stop()
      muxer.release()
    }

    /** One grey level over the whole frame. */
    private fun fill(image: Image, luma: Int) {
      image.planes.forEachIndexed { p, plane ->
        val value = (if (p == 0) luma else 128).toByte()
        val buffer = plane.buffer
        for (i in buffer.position() until buffer.limit()) buffer.put(i, value)
      }
    }
  }
}
