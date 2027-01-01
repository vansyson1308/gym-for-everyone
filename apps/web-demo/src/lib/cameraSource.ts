/** The camera source (browser only: getUserMedia and the pose model). */
import { createAutoDetector, sampleLuma, type AutoDetector } from './detector';
import type { FrameSource, Sample } from './sources';

export class CameraError extends Error {
  constructor(
    readonly reason: 'denied' | 'none' | 'busy' | 'unavailable' | 'cancelled',
    message: string
  ) {
    super(message);
  }
}

/** What the browser's own error names mean for the person. */
const WHY: Readonly<Record<string, CameraError['reason']>> = {
  NotAllowedError: 'denied',
  SecurityError: 'denied',
  NotFoundError: 'none',
  OverconstrainedError: 'none',
  NotReadableError: 'busy',
  AbortError: 'busy',
};

/** The front camera, mirrored on screen, through the auto-picked model. */
export class CameraSource implements FrameSource {
  readonly kind = 'camera' as const;
  private pending: Sample[] = [];
  private stopped = false;
  private lastMediaTime: number | null = null;
  private lumaCanvas = document.createElement('canvas');
  private lumaValue: { t: number; v: number } | null = null;
  detections = 0;
  withPerson = 0;

  private constructor(
    private readonly video: HTMLVideoElement,
    private readonly stream: MediaStream,
    readonly auto: AutoDetector
  ) {}

  /**
   * Opens the camera, then loads the model (seconds on a slow phone). When
   * `signal` aborts in between, the camera goes off at once.
   */
  static async open(
    video: HTMLVideoElement,
    signal?: AbortSignal
  ): Promise<CameraSource> {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      throw new CameraError(WHY[name] ?? 'unavailable', String(e));
    }
    const off = () => {
      stream.getTracks().forEach((tr) => tr.stop());
      if (video.srcObject === stream) video.srcObject = null;
    };
    const cancelled = () => new CameraError('cancelled', 'left while starting');
    if (signal?.aborted) {
      off();
      throw cancelled();
    }
    signal?.addEventListener('abort', off, { once: true });
    try {
      video.srcObject = stream;
      await video.play();
      const auto = await createAutoDetector(video);
      if (signal?.aborted) {
        auto.detector.close();
        throw cancelled();
      }
      signal?.removeEventListener('abort', off);
      const src = new CameraSource(video, stream, auto);
      src.loop();
      return src;
    } catch (e) {
      off();
      throw e instanceof CameraError
        ? e
        : new CameraError('unavailable', String(e));
    }
  }

  private loop = () => {
    if (this.stopped) return;
    const v = this.video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
    };
    // RAF is a display callback, not a video-frame callback. Do not keep
    // stamping the same stalled video time as fresh camera observations.
    const mediaTime = v.currentTime;
    const hasFrameCallback = typeof v.requestVideoFrameCallback === 'function';
    if (
      v.readyState >= 2 &&
      (hasFrameCallback || this.lastMediaTime !== mediaTime)
    ) {
      this.lastMediaTime = mediaTime;
      const now = performance.now();
      const f = this.auto.detector.detect(v, now);
      this.detections++;
      if (f) this.withPerson++;
      this.pending.push({ t: now, frame: f });
      if (this.pending.length > 10) this.pending.shift();
      if (!this.lumaValue || now - this.lumaValue.t > 500) {
        this.lumaValue = { t: now, v: sampleLuma(v, this.lumaCanvas) };
      }
    }
    if (hasFrameCallback) v.requestVideoFrameCallback(this.loop);
    else requestAnimationFrame(this.loop);
  };

  aspect(): number {
    return this.video.videoWidth
      ? this.video.videoWidth / this.video.videoHeight
      : 16 / 9;
  }

  poll(): Sample[] {
    const out = this.pending;
    this.pending = [];
    return out;
  }

  startSet(): void {}
  idle(): void {}
  ended(): boolean {
    return false;
  }

  luma(): number | null {
    return this.lumaValue?.v ?? null;
  }

  close(): void {
    this.stopped = true;
    this.stream.getTracks().forEach((tr) => tr.stop());
    this.video.srcObject = null;
    this.auto.detector.close();
  }
}
