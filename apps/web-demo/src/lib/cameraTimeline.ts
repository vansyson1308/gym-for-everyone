import type { Sample } from './sources';

/** A live source is silent, unlike a delivered frame without a pose. */
const SILENCE_MS = 500;
const MISSING_STEP_MS = 200;

export type CameraTick = Sample & { transportMissing?: true };

/**
 * Timestamped *absence* lets the engine expire old observations even if
 * video callbacks stop. These are not detections. The first timeout fills
 * the missing interval; no filling across intentional workout pauses.
 */
export class CameraTimeline {
  private delivery: number;
  private emitted: number;
  stalled = false;

  constructor(now: number) {
    this.delivery = now;
    this.emitted = now - 1;
  }

  read(samples: Sample[], now: number, paused: boolean): CameraTick[] {
    const out: CameraTick[] = [];
    const fill = (until: number, inclusive: boolean) => {
      if (paused || until - this.delivery < SILENCE_MS) return;
      // A sleeping page is handled by Workout; bound catch-up in precheck.
      let t = Math.max(this.emitted, until - 3000) + MISSING_STEP_MS;
      for (; inclusive ? t <= until : t < until; t += MISSING_STEP_MS) {
        out.push({ t, frame: null, transportMissing: true });
        this.emitted = t;
      }
      // The recovered frame itself does not cover the preceding blind tail.
      if (!inclusive && until - 1 > this.emitted) {
        out.push({ t: until - 1, frame: null, transportMissing: true });
        this.emitted = until - 1;
      }
    };
    for (const s of samples) {
      if (s.t < this.delivery || s.t <= this.emitted) continue;
      fill(s.t, false);
      this.delivery = s.t;
      this.emitted = s.t;
      out.push(s);
    }
    fill(now, true);
    this.stalled = now - this.delivery >= SILENCE_MS;
    if (paused) this.emitted = Math.max(this.emitted, now);
    return out;
  }
}
