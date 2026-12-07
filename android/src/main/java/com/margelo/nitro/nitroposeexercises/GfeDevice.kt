package com.margelo.nitro.nitroposeexercises

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import androidx.annotation.Keep
import androidx.core.content.FileProvider
import com.facebook.proguard.annotations.DoNotStrip
import com.margelo.nitro.NitroModules
import java.io.File

/**
 * Diagnostics and device-lab file helpers (docs/adr/0005-device-lab.md, MT-6).
 *
 * The log lives in the app's private files and rotates between two 512 kB
 * parts (≤ 1 MB). It never contains images or frames, and it only leaves the
 * phone when the user taps "Chia sẻ nhật ký" and chooses an app.
 */
@Keep
@DoNotStrip
class GfeDevice : HybridGfeDeviceSpec() {

  private val lock = Any()

  private val context: Context
    get() = NitroModules.applicationContext
      ?: throw IllegalStateException("React context is not ready")

  private val logDir: File
    get() = File(context.filesDir, "gfe-diagnostics").apply { mkdirs() }

  private val current: File get() = File(logDir, "log.txt")
  private val previous: File get() = File(logDir, "log.1.txt")

  // A camera frame's sensor timestamp is on CLOCK_MONOTONIC (CameraX
  // timestamp source UNKNOWN) or on elapsedRealtime (source REALTIME); the
  // caller picks the clock the timestamp is close to (R09, latency).
  override fun sensorClocksMs(): SensorClocks =
    SensorClocks(
      monotonicMs = System.nanoTime() / 1_000_000.0,
      realtimeMs = SystemClock.elapsedRealtimeNanos() / 1_000_000.0,
    )

  override fun deviceInfo(): DeviceInfo {
    // SoC from Build.SOC_* (API 31+); a field the vendor left unset reads
    // Build.UNKNOWN. Older phones, or none set: Build.HARDWARE (R10).
    val soc = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      listOf(Build.SOC_MANUFACTURER, Build.SOC_MODEL)
        .filter { it.isNotBlank() && it != Build.UNKNOWN }
        .joinToString(" ")
    } else {
      ""
    }
    return DeviceInfo(
      manufacturer = Build.MANUFACTURER,
      model = Build.MODEL,
      hardware = soc.ifEmpty { Build.HARDWARE },
      osVersion = Build.VERSION.RELEASE,
      sdkInt = Build.VERSION.SDK_INT.toDouble(),
      testBuild = isTestBuild(),
    )
  }

  /** `gfe.testBuild` meta-data, set from the app's Gradle property gfeTestBuild. */
  private fun isTestBuild(): Boolean = try {
    val ctx = context
    val info = ctx.packageManager.getApplicationInfo(ctx.packageName, PackageManager.GET_META_DATA)
    info.metaData?.getBoolean("gfe.testBuild", false) ?: false
  } catch (e: Exception) {
    false
  }

  override fun appendLog(line: String) {
    synchronized(lock) {
      val file = current
      if (file.length() > MAX_PART_BYTES) {
        previous.delete()
        file.renameTo(previous)
      }
      current.appendText(line + "\n")
    }
  }

  override fun readLog(): String = synchronized(lock) {
    (if (previous.exists()) previous.readText() else "") +
      (if (current.exists()) current.readText() else "")
  }

  override fun clearLog() {
    synchronized(lock) {
      previous.delete()
      current.delete()
    }
  }

  override fun shareLog(subject: String): Boolean {
    val ctx = context
    val dir = File(ctx.cacheDir, "gfe-share").apply { mkdirs() }
    val out = File(dir, "gym-for-everyone-log.txt")
    out.writeText(readLog())
    val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.gfe.fileprovider", out)
    val send = Intent(Intent.ACTION_SEND).apply {
      type = "text/plain"
      putExtra(Intent.EXTRA_SUBJECT, subject)
      putExtra(Intent.EXTRA_STREAM, uri)
      clipData = ClipData.newRawUri(subject, uri)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    val chooser = Intent.createChooser(send, subject)
    val activity = NitroModules.applicationContext?.currentActivity
    return try {
      if (activity != null) {
        activity.startActivity(chooser)
      } else {
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(chooser)
      }
      true
    } catch (e: Exception) {
      false
    }
  }

  override fun labDir(): String = labFolder().absolutePath

  private fun labFolder(): File {
    val base = context.getExternalFilesDir(null) ?: context.filesDir
    return File(base, "device-lab").apply { mkdirs() }
  }

  private fun labFile(name: String): File {
    require(name.matches(SAFE_NAME)) { "Invalid file name: $name" }
    return File(labFolder(), name)
  }

  override fun writeLabFile(name: String, content: String): String {
    val file = labFile(name)
    file.writeText(content)
    return file.absolutePath
  }

  override fun readLabFile(name: String): String? {
    val file = labFile(name)
    return if (file.isFile) file.readText() else null
  }

  companion object {
    private const val MAX_PART_BYTES = 512L * 1024L
    private val SAFE_NAME = Regex("[A-Za-z0-9._-]{1,128}")
  }
}
