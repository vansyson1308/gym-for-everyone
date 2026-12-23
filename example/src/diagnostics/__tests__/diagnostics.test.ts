import { describe, expect, it } from '@jest/globals';
import { DiagLog, formatDiagLine, sanitize } from '../diagLog';
import { PerfSampler, STALL_MS } from '../perf';
import { JsWatchdog } from '../watchdog';

describe('JS watchdog', () => {
  it('reports a stall only when a tick is more than the threshold late', () => {
    const w = new JsWatchdog(250, 2000);
    expect(w.tick(0)).toBeNull();
    expect(w.tick(250)).toBeNull();
    expect(w.tick(2400)).toBeNull(); // 1.9 s late
    expect(w.tick(4800)).toBe(2400); // blocked ~2.4 s
    w.reset();
    expect(w.tick(99999)).toBeNull();
  });

  // R23: device-smoke logged one "stall" per run, 4.4 to 7.0 s long, at the
  // moment the system share sheet closed. Timers stop behind it; the JS
  // thread does not.
  it('does not call time behind another app a stall', () => {
    const w = new JsWatchdog(250, 2000);
    w.tick(0);
    w.tick(250);
    expect(w.appState('background', 300)).toBeNull();
    // One more timer may run before they all stop.
    expect(w.tick(500)).toBeNull();
    // Coming back, the late timer may run before or after the message.
    expect(w.tick(5377)).toBeNull();
    expect(w.appState('active', 5380)).toBeNull();
    expect(w.tick(5400)).toBeNull();
    expect(w.tick(5650)).toBeNull();
    expect(w.tick(8650)).toBe(3000); // watching again
  });

  it('still reports a stall that runs when the app leaves the front', () => {
    const w = new JsWatchdog(250, 2000);
    w.tick(0);
    expect(w.appState('background', 3000)).toBe(3000);
    expect(w.appState('active', 9000)).toBeNull();
    expect(w.tick(9250)).toBeNull();
  });
});

describe('perf sampler', () => {
  it('emits one sample per second with deltas and stalls', () => {
    const p = new PerfSampler('camera', '480x640 yuv @30');
    const c = { frames: 100, detections: 50, dropped: 5 };
    expect(p.flush(0, c)).toBeNull(); // baseline
    p.result(100, 40, 3, 95.04);
    p.result(200, 42.26, null);
    p.result(200 + STALL_MS + 1, null, 2);
    expect(
      p.flush(900, { frames: 120, detections: 60, dropped: 6 })
    ).toBeNull();
    const s = p.flush(1000, { frames: 130, detections: 63, dropped: 6 })!;
    expect(s).toEqual({
      src: 'camera',
      format: '480x640 yuv @30',
      ms: 1000,
      frames: 30,
      detections: 13,
      dropped: 1,
      infer: [40, 42.3],
      jsLag: [3, 2],
      sensorLag: [95],
      stalls: 1,
      maxGap: 701,
    });
    // Next window starts empty; a stall in progress shows in maxGap.
    const s2 = p.flush(3000, { frames: 130, detections: 63, dropped: 6 })!;
    expect(s2).toMatchObject({ frames: 0, infer: [], stalls: 0, maxGap: 2099 });
    expect(s2.sensorLag).toBeUndefined();
    p.setFormat('640x480');
    expect(p.flush(3100, c, true)).toMatchObject({
      format: '640x480',
      ms: 100,
    });
  });
});

describe('diagnostic log', () => {
  it('keeps scalars only and trims long strings', () => {
    expect(
      sanitize({
        a: 1,
        b: 'x'.repeat(400),
        c: [1, 2],
        d: { e: 1 },
        f: NaN,
        g: true,
        h: null,
      })
    ).toEqual({ a: 1, b: 'x'.repeat(300), f: null, g: true, h: null });
  });

  it('writes JSON lines to the file sink and to the console with a tag', () => {
    const file: string[] = [];
    const out: string[] = [];
    const log = new DiagLog(
      { append: (l) => file.push(l), console: (l) => out.push(l) },
      () => Date.UTC(2026, 11, 5, 10, 0, 0)
    );
    log.log('js-stall', { ms: 2400 });
    expect(file).toEqual([
      '{"t":"2026-12-05T10:00:00.000Z","kind":"js-stall","ms":2400}',
    ]);
    expect(out[0]).toBe(`GFE_DIAG ${file[0]}`);
    expect(formatDiagLine(0, 'app-start')).toBe(
      '{"t":"1970-01-01T00:00:00.000Z","kind":"app-start"}'
    );
  });

  it('never throws when the file sink fails', () => {
    const out: string[] = [];
    const log = new DiagLog({
      append: () => {
        throw new Error('disk full');
      },
      console: (l) => out.push(l),
    });
    expect(() => log.log('error', { message: 'x' })).not.toThrow();
    expect(out).toHaveLength(1);
  });
});
