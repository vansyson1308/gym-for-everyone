/**
 * Where a guided workout's frames come from (R13 MS-11):
 * - the camera through the pose model (frames stay in memory), or
 * - a "fake camera" that replays the joint data of a preview set, for the
 *   automated tests and the showcase clip: no images, no detector.
 * Both hand out the same PoseFrames; the workout cannot tell them apart.
 */
import type { PoseFrame } from '@gfe/core';

export type Sample = { t: number; frame: PoseFrame | null };

export interface FrameSource {
  readonly kind: 'camera' | 'replay';
  /** Frame width / height. */
  aspect(): number;
  /** New detections since the last call, oldest first. */
  poll(now: number): Sample[];
  /** Replay: play the movement from its start at `now`. */
  startSet(now: number): void;
  /** Replay: back to the still start pose. */
  idle(now: number): void;
  /** Replay: the movement data ran out. */
  ended(now: number): boolean;
  /** Mean luma of the picture (camera), or null. */
  luma(): number | null;
  close(): void;
}

/** Replays a preview set; holds its first frame while idle. */
export class ReplaySource implements FrameSource {
  readonly kind = 'replay' as const;
  private mode: 'idle' | 'play' = 'idle';
  private start = 0;
  private idx = 0;
  private lastIdle = -Infinity;
  private readonly t0: number;

  constructor(private readonly frames: readonly PoseFrame[]) {
    this.t0 = frames[0]?.t ?? 0;
  }

  aspect(): number {
    const f = this.frames[0];
    return f ? f.width / f.height : 16 / 9;
  }

  startSet(now: number): void {
    this.mode = 'play';
    this.start = now;
    this.idx = 0;
  }

  idle(now: number): void {
    this.mode = 'idle';
    this.lastIdle = now - 1000;
  }

  ended(now: number): boolean {
    return (
      this.mode === 'play' &&
      this.idx >= this.frames.length &&
      now - this.start > 0
    );
  }

  poll(now: number): Sample[] {
    if (this.frames.length === 0) return [];
    if (this.mode === 'idle') {
      // The still start pose at 30 frames/s.
      if (now - this.lastIdle < 33) return [];
      this.lastIdle = now;
      const f = this.frames[0]!;
      return [{ t: now, frame: { ...f, t: now } }];
    }
    const out: Sample[] = [];
    const clip = now - this.start;
    while (
      this.idx < this.frames.length &&
      this.frames[this.idx]!.t - this.t0 <= clip
    ) {
      const f = this.frames[this.idx++]!;
      const t = this.start + (f.t - this.t0);
      out.push({ t, frame: { ...f, t } });
    }
    return out;
  }

  luma(): number | null {
    return null;
  }

  close(): void {}
}
