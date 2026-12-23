import { describe, expect, it } from '@jest/globals';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { mainDetectorSamples, summarizePerf } from '../perf';
import { pipelineProblem, smokePart, smokeReport } from '../report';
import {
  parseGfxinfo,
  parseMeminfoPssKb,
  percentile,
  scanLogcat,
  table,
} from '../reportLib';

const GFX = `Applications Graphics Acceleration Info:
Uptime: 1234 Realtime: 1234

** Graphics info for pid 4242 [com.gymforeveryone.app] **

Stats since: 123456789ns
Total frames rendered: 1,812
Janky frames: 97 (5.35%)
Janky frames (legacy): 120 (6.62%)
50th percentile: 9ms
90th percentile: 17ms
95th percentile: 23ms
99th percentile: 61ms
Number Missed Vsync: 12
Number High input latency: 0
Number Slow UI thread: 40
Number Slow bitmap uploads: 0
Number Slow issue draw commands: 5
Number Frame deadline missed: 80
Number Frozen frames: 2
`;

const MEM_NEW = `Applications Memory Usage (in Kilobytes):
 App Summary
                       Pss(KB)                        Rss(KB)
                        ------                         ------
           Java Heap:    12000                          30000
               TOTAL PSS:   187,654            TOTAL RSS:   250000       TOTAL SWAP PSS:      12
`;

const MEM_OLD = `                   Pss  Private  Private  SwapPss     Heap     Heap     Heap
                 Total    Dirty    Clean    Dirty     Size    Alloc     Free
        TOTAL   154321    10000     2000        0    40000    30000    10000
`;

const LOGCAT = [
  '12-05 10:00:00.000  1000  1000 E AndroidRuntime: FATAL EXCEPTION: main',
  '12-05 10:00:00.000  1000  1000 E AndroidRuntime: Process: com.android.other, PID: 1000',
  '12-05 10:00:01.000  4242  4300 E AndroidRuntime: FATAL EXCEPTION: CameraThread',
  '12-05 10:00:01.000  4242  4300 E AndroidRuntime: Process: com.gymforeveryone.app, PID: 4242',
  '12-05 10:00:01.000  4242  4300 E AndroidRuntime: java.lang.IllegalStateException: boom',
  '12-05 10:00:02.000   500   600 E ActivityManager: ANR in com.gymforeveryone.app (com.gymforeveryone.app/.MainActivity)',
  '12-05 10:00:02.500   500   600 E ActivityManager: ANR in com.google.android.apps.nexuslauncher (com.google.android.apps.nexuslauncher/.NexusLauncherActivity)',
  '12-05 10:00:02.600   500   600 E ActivityManager: ANR in com.gymforeveryone.app.helper',
  '12-05 10:00:03.000  4242  4250 I ReactNativeJS: GFE_PERF {"src":"camera","frames":30,"detections":10,"infer":[40,50],"jsLag":[5]}',
  '12-05 10:00:04.000  4242  4250 I ReactNativeJS: GFE_PERF {"src":"camera","frames":',
  '12-05 10:00:05.000  4242  4250 I ReactNativeJS: GFE_DIAG {"kind":"js-stall","ms":2500}',
].join('\n');

describe('device report parsers', () => {
  it('reads gfxinfo summary lines', () => {
    expect(parseGfxinfo(GFX)).toEqual({
      totalFrames: 1812,
      jankyFrames: 97,
      jankyPct: 5.35,
      p50Ms: 9,
      p90Ms: 17,
      p95Ms: 23,
      p99Ms: 61,
      slowUiThread: 40,
      frozenFrames: 2,
    });
    expect(parseGfxinfo('').totalFrames).toBeNull();
  });

  it('reads TOTAL PSS in both meminfo layouts', () => {
    expect(parseMeminfoPssKb(MEM_NEW)).toBe(187654);
    expect(parseMeminfoPssKb(MEM_OLD)).toBe(154321);
    expect(parseMeminfoPssKb('nothing')).toBeNull();
  });

  it('keeps only crashes and ANRs of the app, and parses its JSON lines', () => {
    const s = scanLogcat(LOGCAT, 'com.gymforeveryone.app');
    expect(s.fatal).toHaveLength(1);
    expect(s.fatal[0]).toContain('CameraThread');
    expect(s.anr).toHaveLength(1);
    // Another process freezing (the launcher on a cold boot) is kept apart;
    // a package name that only starts with ours is not ours.
    expect(s.systemAnr).toHaveLength(2);
    expect(s.systemAnr[0]).toContain('nexuslauncher');
    expect(s.perf).toEqual([
      {
        src: 'camera',
        frames: 30,
        detections: 10,
        infer: [40, 50],
        jsLag: [5],
      },
    ]);
    expect(s.diag).toEqual([{ kind: 'js-stall', ms: 2500 }]);
  });

  it('computes interpolated percentiles and tables', () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
    expect(percentile([10, 0, 5, NaN], 100)).toBe(10);
    expect(table(['a', 'b'], [[1, 'x']])).toBe(
      '| a | b |\n|---|---|\n| 1 | x |'
    );
  });
});

describe('perf summary', () => {
  it('keeps the main detector samples apart from a later GPU run (R08)', () => {
    const raw = [
      { detector: 'mp-full', infer: [20] },
      { infer: [21] },
      { detector: 'mp-full', infer: [22] },
      { detector: 'mp-full-gpu', infer: [500] },
    ];
    expect(mainDetectorSamples(raw)).toHaveLength(3);
    expect(mainDetectorSamples([{ infer: [1] }])).toHaveLength(1);
  });

  it('pools per-frame values across samples', () => {
    const s = summarizePerf([
      {
        format: '640x480 yuv',
        frames: 30,
        detections: 10,
        infer: [10, 20],
        jsLag: [1],
        sensorLag: [40, 60],
        stalls: 1,
        dropped: 2,
      },
      {
        frames: 15,
        detections: 5,
        infer: [30],
        jsLag: [3, 5],
        sensorLag: [80],
        ms: 500,
        dropped: 1,
      },
    ]);
    expect(s).toEqual({
      samples: 2,
      format: '640x480 yuv',
      cameraFps: 30,
      detectFps: 10,
      inferP50: 20,
      inferP95: 29,
      jsLagP95: 4.8,
      sensorLagP95: 78,
      stalls700: 1,
      dropped: 3,
    });
    expect(summarizePerf([])).toBeNull();
    expect(summarizePerf([{ src: 'camera' }])!.dropped).toBeNull();
  });
});

describe('smoke report', () => {
  it('summarises a run directory and flags failures', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gfe-smoke-'));
    mkdirSync(path.join(dir, 'screens'));
    writeFileSync(path.join(dir, 'screens', '01-home.png'), '');
    writeFileSync(path.join(dir, 'gfxinfo.txt'), GFX);
    writeFileSync(path.join(dir, 'meminfo-start.txt'), MEM_OLD);
    writeFileSync(path.join(dir, 'meminfo-end.txt'), MEM_NEW);
    writeFileSync(path.join(dir, 'device-model.txt'), 'sdk_gphone64_x86_64\n');
    writeFileSync(path.join(dir, 'android-version.txt'), '14\n');
    writeFileSync(path.join(dir, 'logcat.txt'), LOGCAT);
    const bad = smokeReport(dir, 'abc123');
    expect(bad).toContain('KHÔNG ĐẠT');
    expect(bad).toContain('`abc123`');
    expect(bad).toContain('screens/01-home.png');
    expect(bad).toContain('Tăng: 32.6 MB');
    expect(bad).toContain('JS đứng > 2 s (GFE_DIAG js-stall): 1 lần');

    writeFileSync(path.join(dir, 'logcat.txt'), '');
    const good = smokeReport(dir);
    expect(good).toContain('# device-smoke — ĐẠT');
    expect(good).toContain('chưa ghi số đo');
    expect(good).toContain('Chia sẻ nhật ký (MT-6): –');

    writeFileSync(
      path.join(dir, 'screen-size.txt'),
      'Physical size: 320x640\nOverride size: 1080x2400\nPhysical density: 160\nOverride density: 420\n'
    );
    writeFileSync(
      path.join(dir, 'share-sheet.txt'),
      'mCurrentFocus=Window{1 u0 com.android.intentresolver/.ChooserActivity}\nshare sheet open\n'
    );
    const shared = smokeReport(dir);
    expect(shared).toContain('Override size: 1080x2400; Physical density: 160');
    expect(shared).toContain('bảng chia sẻ của hệ thống đã mở');

    // R23: a restart of Maestro's own driver is reported, not hidden.
    expect(shared).not.toContain('Maestro');
    writeFileSync(path.join(dir, 'maestro-restarts.txt'), 'again\n');
    expect(smokeReport(dir)).toContain('không phải lỗi app): 1 lần');
    expect(smokeReport(dir)).toContain('— ĐẠT');

    writeFileSync(path.join(dir, 'part.txt'), 'measure\n');
    const measured = smokeReport(dir);
    expect(measured).toContain('# device-smoke (phần đo 5 phút) — ĐẠT');
    expect(measured).toContain('không dựng cảnh 3D');
    writeFileSync(path.join(dir, 'part.txt'), 'screens\n');
    expect(smokeReport(dir)).toContain('(phần ảnh chụp 1080×2400)');
  });

  it('reads the smoke part', () => {
    expect(smokePart('measure\n')).toBe('measure');
    expect(smokePart('screens')).toBe('screens');
    expect(smokePart('other')).toBeNull();
    expect(smokePart(null)).toBeNull();
  });
});

describe('camera pipeline check', () => {
  it('fails when no detector result reaches JS', () => {
    expect(pipelineProblem([], [])).toBeNull();
    expect(
      pipelineProblem(
        [{ frames: 30, detections: 10, jsLag: [] }, { frames: 30 }],
        [
          {
            kind: 'error',
            where: 'frame-pipeline',
            count: 3,
            message: 'detect: boom',
          },
        ]
      )
    ).toBe(
      'Không có kết quả nhận diện nào tới JS trong 2 giây đo (lỗi worklet: detect: boom)'
    );
    expect(pipelineProblem([{ jsLag: [5] }], [])).toBeNull();
    expect(
      pipelineProblem(
        [{ jsLag: [5] }],
        [{ kind: 'error', where: 'frame-pipeline', count: 1, message: 'x' }]
      )
    ).toBe('Lỗi worklet 1 lần: x');
  });
});
