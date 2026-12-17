/** The camera source (browser only: getUserMedia and the pose model). */
import { createAutoDetector, sampleLuma, type AutoDetector } from './detector';
import type { FrameSource, Sample } from './sources';

export class CameraError extends Error {
  constructor(
    readonly reason: 'denied' | 'unavailable',
    message: string
  ) {
    super(message);
  }
}

/** The front camera, mirrored on screen, through the auto-picked model. */
export class CameraSource implements FrameSource {
  readonly kind = 'camera' as const;
  private pending: Sample[] = [];
  private stopped = false;
  private lumaCanvas = document.createElement('canvas');
  private lumaValue: { t: number; v: number } | null = null;
  detections = 0;
  withPerson = 0;

  private constructor(
    private readonly video: HTMLVideoElement,
    private readonly stream: MediaStream,
    readonly auto: AutoDetector
  ) {}

  static async open(video: HTMLVideoElement): Promise<CameraSource> {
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
      const denied =
        e instanceof DOMException &&
        (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      throw new CameraError(denied ? 'denied' : 'unavailable', String(e));
    }
    try {
      video.srcObject = stream;
      await video.play();
      const auto = await createAutoDetector(video);
      const src = new CameraSource(video, stream, auto);
      src.loop();
      return src;
    } catch (e) {
      stream.getTracks().forEach((tr) => tr.stop());
      throw new CameraError('unavailable', String(e));
    }
  }

  private loop = () => {
    if (this.stopped) return;
    const v = this.video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
    };
    if (v.readyState >= 2) {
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
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(this.loop);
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
