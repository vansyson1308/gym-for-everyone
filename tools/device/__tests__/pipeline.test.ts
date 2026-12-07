import { describe, expect, it } from '@jest/globals';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import type { PerfSample } from '../../../example/src/diagnostics/perf';
import { parseLoopPlan } from '../../../example/src/deviceLab/loopPlan';
import {
  pipelineMarkdown,
  pipelineProblems,
  readSegments,
  segmentRow,
  WARMUP_S,
  type Segment,
} from '../pipeline';

const ROOT = path.resolve(__dirname, '../../..');

const sample = (i: number, extra: Partial<PerfSample> = {}): PerfSample => ({
  src: 'camera',
  ms: 1000,
  frames: 30,
  detections: 8,
  dropped: 2,
  infer: [40],
  jsLag: [10],
  sensorLag: [100 + i],
  stalls: 0,
  maxGap: 150,
  delegate: 'cpu',
  gaps: { n: 30, mean: 33.3, over50: 1 },
  counts: { replaced: 3 },
  split: { arrive: [40], wait: [1], call: [8], toJs: [12], core: [3] },
  steps: { convert: [7], queue: [2], infer: [90] },
  ...extra,
});

describe('camera-pipeline report (R10 Part C)', () => {
  const seg: Segment = {
    file: 'camera-1-mp-full-gpu.json',
    detector: 'mp-full-gpu',
    pipeline: { worker: true, fakeBusyMs: 60 },
    samples: [
      // Warm-up seconds are left out.
      ...Array.from({ length: WARMUP_S }, (_, i) =>
        sample(i, { frames: 0, detections: 0, delegate: null })
      ),
      ...Array.from({ length: 10 }, (_, i) => sample(i)),
    ],
  };

  it('sums rates and drops over the segment after the warm-up', () => {
    const r = segmentRow(seg);
    expect(r.label).toBe('worker, bận giả 60 ms');
    expect(r.seconds).toBe(10);
    expect(r.cameraFps).toBeCloseTo(30);
    expect(r.fOp).toBeCloseTo(8);
    expect(r.gapMean).toBeCloseTo(33.3);
    expect(r.gapOver50).toBeCloseTo(1 / 30);
    expect(r.refused).toBe(20);
    expect(r.replaced).toBe(30);
    expect(r.delegate).toBe('cpu');
    expect(r.split.call).toEqual({ p50: 8, p95: 8, n: 10 });
    expect(r.split.sensorLag?.p95).toBe(109);
    expect(r.steps.infer?.p50).toBe(90);
  });

  it('writes one row per segment and flags missing results', () => {
    const md = pipelineMarkdown([segmentRow(seg)], 'abcdef123');
    expect(md).toContain('(abcdef1)');
    expect(md).toContain(
      '| worker, bận giả 60 ms | 10 | 30.0 | 33.3 | 3% | 8.0 | 20 | 30 | cpu |'
    );
    expect(pipelineProblems([seg], 1)).toEqual([]);
    expect(pipelineProblems([seg], 2)[0]).toMatch(/1\/2/);
    const empty = {
      ...seg,
      samples: seg.samples.map((s) => ({ ...s, detections: 0 })),
    };
    expect(pipelineProblems([empty], 1)[0]).toMatch(/không có kết quả/);
  });

  it('reads the segment files in order', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pipe-'));
    try {
      for (const n of [2, 10, 1]) {
        writeFileSync(
          path.join(dir, `camera-${n}-mp-full-gpu.json`),
          JSON.stringify({
            detector: 'mp-full-gpu',
            seconds: 60,
            pipeline: { worker: n > 1, fakeBusyMs: n },
            samples: [],
          })
        );
      }
      writeFileSync(path.join(dir, 'smoke-done.json'), '{}');
      expect(readSegments(dir).map((s) => s.file)).toEqual([
        'camera-1-mp-full-gpu.json',
        'camera-2-mp-full-gpu.json',
        'camera-10-mp-full-gpu.json',
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('plans hold and worker at 0, 60 and 120 ms on mp-full', () => {
    const text = readFileSync(
      path.join(ROOT, 'tools/device/pipeline-loop.json'),
      'utf8'
    );
    const plan = parseLoopPlan(text, 'mlkit');
    expect(plan.map((s) => [s.detector, s.pipeline])).toEqual([
      ['mp-full-gpu', { worker: false, fakeBusyMs: 0 }],
      ['mp-full-gpu', { worker: false, fakeBusyMs: 60 }],
      ['mp-full-gpu', { worker: false, fakeBusyMs: 120 }],
      ['mp-full-gpu', { worker: true, fakeBusyMs: 0 }],
      ['mp-full-gpu', { worker: true, fakeBusyMs: 60 }],
      ['mp-full-gpu', { worker: true, fakeBusyMs: 120 }],
    ]);
  });
});
