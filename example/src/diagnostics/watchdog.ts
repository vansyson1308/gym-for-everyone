/**
 * JS thread watchdog (MT-6). A JS timer cannot run while the JS thread is
 * blocked, so a stall is seen afterwards as a late tick: if a tick scheduled
 * every `intervalMs` arrives more than `thresholdMs` late, the thread was
 * blocked for about that long. The caller logs it (GFE_DIAG js-stall).
 *
 * React Native also stops JS timers while the app is in the background
 * (Android: JavaTimerManager.onHostPause), with the thread free. Behind the
 * system share sheet that looked like one 4-7 s stall in every device-smoke
 * run (R23), so the caller passes on every AppState change.
 */
export class JsWatchdog {
  private last: number | null = null;
  private paused = false;

  constructor(
    readonly intervalMs = 250,
    readonly thresholdMs = 2000
  ) {}

  /** Call on every timer tick; returns the stall length (ms) or null. */
  tick(now: number): number | null {
    if (this.paused) return null;
    const last = this.last;
    this.last = now;
    if (last === null) return null;
    const late = now - last - this.intervalMs;
    return late > this.thresholdMs ? Math.round(late + this.intervalMs) : null;
  }

  reset() {
    this.last = null;
  }

  /**
   * Call on every AppState change. Leaving the front ends the watch, since the
   * timers have stopped, and returns a stall that was still running then (this
   * message waited for the thread too). Back in front, the watch starts anew.
   */
  appState(state: string, now: number): number | null {
    const stall = this.tick(now);
    this.paused = state !== 'active';
    this.reset();
    return stall;
  }
}
