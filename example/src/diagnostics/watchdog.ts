/**
 * JS thread watchdog (MT-6). A JS timer cannot run while the JS thread is
 * blocked, so a stall is seen afterwards as a late tick: if a tick scheduled
 * every `intervalMs` arrives more than `thresholdMs` late, the thread was
 * blocked for about that long. The caller logs it (GFE_DIAG js-stall).
 */
export class JsWatchdog {
  private last: number | null = null;

  constructor(
    readonly intervalMs = 250,
    readonly thresholdMs = 2000
  ) {}

  /** Call on every timer tick; returns the stall length (ms) or null. */
  tick(now: number): number | null {
    const last = this.last;
    this.last = now;
    if (last === null) return null;
    const late = now - last - this.intervalMs;
    return late > this.thresholdMs ? Math.round(late + this.intervalMs) : null;
  }

  reset() {
    this.last = null;
  }
}
