package com.margelo.nitro.nitroposeexercises

/**
 * Time of each step of the detection path (R08, docs/adr/0006-pose-detector.md),
 * one collector per frame source. Values wait here until JS drains them
 * (once a second for the camera, once per clip for replay). Numbers only:
 * no frames, no landmarks. Thread-safe: the camera worker or the replay
 * thread records, the JS thread drains.
 */
internal class StepTimings {
  private val lock = Any()
  private val steps = LinkedHashMap<String, FloatArray>()
  private val counts = HashMap<String, Int>()
  /** Event counters, e.g. "replaced" camera frames (R10). */
  private val events = LinkedHashMap<String, Long>()

  /** Delegate that ran ("cpu", "gpu") or null before the first detection. */
  @Volatile var delegate: String? = null
  /** Why a requested GPU delegate is not used, if it is not. */
  @Volatile var fallback: String? = null

  fun record(step: String, ms: Double) {
    synchronized(lock) {
      val n = counts[step] ?: 0
      if (n >= MAX_PER_STEP) return
      val arr = steps.getOrPut(step) { FloatArray(MAX_PER_STEP) }
      arr[n] = ms.toFloat()
      counts[step] = n + 1
    }
  }

  /** Counts one [event] (drained with the step times). */
  fun count(event: String) {
    synchronized(lock) { events[event] = (events[event] ?: 0L) + 1 }
  }

  /** Clears the values and returns them as a JSON object (rounded to 0.1 ms). */
  fun drainJson(): String {
    val sb = StringBuilder()
    synchronized(lock) {
      sb.append("{\"delegate\":").append(quote(delegate))
      sb.append(",\"fallback\":").append(quote(fallback))
      sb.append(",\"steps\":{")
      var first = true
      for ((name, arr) in steps) {
        val n = counts[name] ?: 0
        if (!first) sb.append(',')
        first = false
        sb.append('"').append(name).append("\":[")
        for (i in 0 until n) {
          if (i > 0) sb.append(',')
          sb.append(Math.round(arr[i] * 10.0) / 10.0)
        }
        sb.append(']')
      }
      sb.append("},\"counts\":{")
      first = true
      for ((name, n) in events) {
        if (!first) sb.append(',')
        first = false
        sb.append('"').append(name).append("\":").append(n)
      }
      sb.append("}}")
      steps.clear()
      counts.clear()
      events.clear()
    }
    return sb.toString()
  }

  companion object {
    /** A sample never holds more than this many values per step. */
    const val MAX_PER_STEP = 4096

    fun quote(s: String?): String =
      if (s == null) "null"
      else "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ").take(200) + "\""
  }
}
