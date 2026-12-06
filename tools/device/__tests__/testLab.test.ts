import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { readConfig, testLabStagePlan } from '../replay';
import {
  cameraC3,
  cameraFigures,
  clearFail,
  deviceMarkdown,
  driftMarkdown,
  estimateMinutes,
  landmarkDrift,
  type DriftFrame,
  loopJson,
  replayC3,
  resultsBucket,
  stageOf,
  TEST_LAB_MAX_MINUTES,
  type CameraSegmentFile,
  type ReplayPerf,
} from '../testLabLib';

const ROOT = path.resolve(__dirname, '../../..');

describe('Test Lab results bucket (QC-R07)', () => {
  it('reads the bucket from the console link gcloud prints', () => {
    const log =
      'Uploading [app.apk] to Firebase Test Lab...\n' +
      'Raw results will be stored in your GCS bucket at ' +
      '[https://console.developers.google.com/storage/browser/test-lab-4jw7su4h6h216-k1rb771ii4z0w/gfe-123-1/]\n';
    expect(resultsBucket(log)).toBe('test-lab-4jw7su4h6h216-k1rb771ii4z0w');
  });
  it('also accepts a gs:// URL and says null when there is none', () => {
    expect(resultsBucket('at gs://my-bucket_1/dir/')).toBe('my-bucket_1');
    expect(resultsBucket('ERROR: quota exceeded')).toBeNull();
  });
});

describe('shipped Test Lab stages (R08)', () => {
  const cfg = readConfig();
  const lab = cfg.testLab!;
  // Pessimistic frames per second on the slowest phone (QC-R07: mp-full
  // R07 converter 4.9/s, ML Kit 18/s); GPU and R08 CPU unknown before R08.
  const slow = (d: string) =>
    d.startsWith('mlkit')
      ? 15
      : d.endsWith('-r07')
        ? 4.5
        : d.endsWith('-gpu')
          ? 10
          : 6;

  it('defaults to the two OPPO phones of QC-R07', () => {
    expect(lab.devices).toBe(
      'model=OP573DL1,version=34 model=OP5759L1,version=34'
    );
  });

  it('uses Mendeley and DVIDS sources only (no MM-Fit), core exercises', () => {
    const plan = testLabStagePlan(cfg, 'final');
    expect(plan.every((p) => !/mmfit|zenodo/i.test(p.clipId + p.url))).toBe(
      true
    );
    expect(new Set(plan.map((p) => p.exercise))).toEqual(
      new Set(['squat', 'pushup', 'plank'])
    );
    // One push-up clip with a hip fault (QC-R07).
    expect(lab.clips).toContain('pushup-mendeley-s002-bad-side');
  });

  it.each(['screen', 'final'])(
    'stage %s fits one 45-minute execution',
    (name) => {
      const stage = stageOf(lab, name);
      const plan = testLabStagePlan(cfg, name);
      expect(new Set(plan.map((p) => p.detector))).toEqual(
        new Set(stage.replay.detectors)
      );
      expect(estimateMinutes(plan, stage, slow)).toBeLessThan(
        TEST_LAB_MAX_MINUTES
      );
      expect(JSON.parse(loopJson(stage)).camera).toEqual(stage.camera);
    }
  );

  it('final gives every candidate 5 camera minutes and the whole subset', () => {
    const stage = stageOf(lab, 'final');
    expect(stage.camera.every((c) => c.seconds >= 300)).toBe(true);
    expect(stage.replay.clips).toBeUndefined();
    const camera = new Set(stage.camera.map((c) => c.detector));
    expect(stage.replay.detectors.every((d) => camera.has(d))).toBe(true);
  });

  it('rejects an unknown stage', () => {
    expect(() => stageOf(lab, 'nope')).toThrow(/screen, final/);
  });
});

describe('Test Lab workflow files (QC-R07 fixes)', () => {
  const sh = readFileSync(path.join(ROOT, 'tools/device/test-lab.sh'), 'utf8');
  const yml = readFileSync(
    path.join(ROOT, '.github/workflows/test-lab.yml'),
    'utf8'
  );
  const runs = sh.match(/gcloud firebase test android run\b/g) ?? [];

  it('runs camera and replay in one execution, without screen video', () => {
    expect(runs).toHaveLength(1);
    expect(sh).toContain('--scenario-numbers=1,2');
    expect(sh).toContain('--no-record-video');
    expect(sh).toContain('--timeout=45m');
  });

  it('creates the destination first and never pulls *.mp4', () => {
    const mk = sh.indexOf('mkdir -p "$OUT/results"');
    const pull = sh.indexOf('gsutil -m -q rsync');
    expect(mk).toBeGreaterThan(0);
    expect(pull).toBeGreaterThan(mk);
    expect(sh).toMatch(/rsync -r -x '\.\*\\\.\[mM\]\[pP\]4\$'/);
    expect(sh).toContain('find "$OUT" -iname \'*.mp4\' -print -delete');
    expect(sh).toContain('replay.ts bucket');
  });

  it('keeps video out of the uploaded artifact', () => {
    expect(yml).toContain('!.cache/test-lab/**/*.mp4');
    expect(yml).toContain('Check that no video is uploaded');
    expect(yml).toContain('loop-test-lab');
  });

  it('runs by hand only: no schedule, secrets check kept (QC-R08)', () => {
    expect(yml).not.toMatch(/^\s*schedule:/m);
    expect(yml).not.toMatch(/cron:/);
    expect(yml).toMatch(/^\s*workflow_dispatch:/m);
    expect(yml).toMatch(/^\s*secrets-check:/m);
  });

  it('reads the replay reports before moving them to run-1/', () => {
    const report = yml.indexOf('replay.ts test-lab-report');
    const move = yml.indexOf('-exec mv {} "$d/device-lab/run-1/"');
    expect(report).toBeGreaterThan(0);
    expect(move).toBeGreaterThan(report);
  });
});

describe('landmarkDrift (GPU vs CPU twin, ADR-0006 round 2)', () => {
  const frame = (t: number, dx = 0, v = 0.9): DriftFrame => ({
    t,
    lm: Array.from({ length: 33 }, (_, i) => ({
      x: 0.3 + i * 0.01 + dx,
      y: 0.5,
      v,
    })),
  });
  const ref = Array.from({ length: 100 }, (_, i) => frame(i * 33));

  it('is zero for identical landmarks and matches frames by time', () => {
    const d = landmarkDrift(
      ref.map((f) => ({ ...f, t: f.t + 5 })),
      ref
    );
    expect(d.matched).toBe(100);
    expect(d.median).toBe(0);
    expect(d.pass).toBe(true);
  });

  it('fails a constant 2 % offset and passes 0.5 %', () => {
    expect(
      landmarkDrift(
        ref.map((f) => frame(f.t, 0.02)),
        ref
      ).pass
    ).toBe(false);
    const ok = landmarkDrift(
      ref.map((f) => frame(f.t, 0.005)),
      ref
    );
    expect(ok.median).toBeCloseTo(0.005, 6);
    expect(ok.pass).toBe(true);
  });

  it('counts presence mismatches and skips frames too far apart', () => {
    const cand = ref.map((f, i) => (i < 5 ? frame(f.t, 0, 0) : f));
    const d = landmarkDrift(cand, ref);
    expect(d.presenceMismatch).toBe(5);
    expect(d.pass).toBe(false);
    expect(landmarkDrift([frame(10_000)], ref).matched).toBe(0);
  });

  it('prints a row per clip, missing data included', () => {
    const md = driftMarkdown([
      {
        clipId: 'a',
        detector: 'mp-full-gpu',
        twin: 'mp-full',
        drift: landmarkDrift(ref, ref),
      },
      { clipId: 'b', detector: 'mp-lite-gpu', twin: 'mp-lite', drift: null },
    ]);
    expect(md).toContain('| a | mp-full-gpu | mp-full (emulator) | 100 | 0 |');
    expect(md).toContain('thiếu dữ liệu');
  });
});

const seg = (over: Partial<CameraSegmentFile> = {}): CameraSegmentFile => ({
  detector: 'mp-lite-gpu',
  seconds: 300,
  reps: 0,
  samples: Array.from({ length: 300 }, (_, i) => ({
    ms: 1000,
    frames: 30,
    detections: i === 0 ? 3 : 20,
    infer: [30, 40, 50],
    jsLag: [5],
    stalls: 0,
    maxGap: 120,
    delegate: 'gpu',
    fallback: null,
    steps: { yuv: [6, 8], infer: [20, 22] },
  })),
  ...over,
});

const rep = (
  id: string,
  over: Partial<ReplayPerf['perf']> = {}
): ReplayPerf => ({
  id,
  detectorId: 'mp-lite-gpu',
  frames: 900,
  perf: {
    detectFps: 22,
    inferP50: 35,
    inferP95: 50,
    stalls700: 0,
    delegate: 'gpu',
    fallback: null,
    steps: { yuv: { p50: 6, p95: 8, n: 900 } },
    ...over,
  },
});

describe('C3 on a real phone (ADR-0006 round 2)', () => {
  it('summarises a camera segment and passes it', () => {
    const f = cameraFigures(seg());
    expect(f.detectFps).toBe(20); // first sample (start-up) left out
    expect(f.inferP95).toBe(50);
    expect(f.steps.yuv).toEqual({ p50: 7, p95: 8, n: 600 });
    expect(cameraC3(f).pass).toBe(true);
  });

  it('fails slow, stalling, short or fallen-back camera runs', () => {
    const slow = seg({
      samples: seg().samples.map((s) => ({
        ...s,
        detections: 8,
        infer: [116, 187],
      })),
    });
    expect(cameraC3(cameraFigures(slow)).why.join(' ')).toMatch(
      /fps 8.0 < 15.*p95 18\d > 80/
    );
    const stall = seg({
      samples: [...seg().samples, { stalls: 1, detections: 20 }],
    });
    expect(cameraC3(cameraFigures(stall)).why).toContain('1 khung đứng');
    expect(cameraC3(cameraFigures(seg({ seconds: 60 }))).pass).toBe(false);
    const fb = seg({
      samples: seg().samples.map((s) => ({
        ...s,
        delegate: 'cpu',
        fallback: 'create: no GPU',
      })),
    });
    expect(cameraC3(cameraFigures(fb)).why).toContain('GPU rơi về CPU');
  });

  it('needs every replay clip to pass', () => {
    expect(replayC3([rep('a'), rep('b')], 2).pass).toBe(true);
    expect(replayC3([rep('a')], 2).why).toEqual(['1/2 clip']);
    expect(replayC3([rep('a'), rep('b', { inferP95: 81 })], 2).pass).toBe(
      false
    );
    expect(replayC3([rep('a', { stalls700: 2 })], 1).pass).toBe(false);
  });

  it('calls a fail clear only beyond 20 % of a threshold', () => {
    expect(clearFail(8, 187, 0)).toBe(true);
    expect(clearFail(13, 85, 0)).toBe(false);
    expect(clearFail(20, 97, 0)).toBe(true);
    expect(clearFail(20, 50, 1)).toBe(true);
  });

  it('writes one markdown section per phone with a C3 verdict', () => {
    const md = deviceMarkdown(
      'OP5759L1-34-en-portrait',
      [
        seg(),
        seg({
          detector: 'mp-full',
          samples: seg().samples.map((s) => ({
            ...s,
            detections: 7,
            infer: [150, 210],
            delegate: 'cpu',
          })),
        }),
      ],
      [
        rep('a'),
        rep('b'),
        {
          ...rep('c'),
          detectorId: 'mp-full',
          perf: {
            ...rep('c').perf,
            detectFps: 6,
            inferP95: 220,
            delegate: 'cpu',
          },
        },
      ],
      new Map([
        ['mp-lite-gpu', 2],
        ['mp-full', 1],
      ])
    );
    expect(md).toContain('## OP5759L1-34-en-portrait');
    expect(md).toMatch(/\| mp-lite-gpu \| đạt \| đạt \| ĐẠT \|/);
    expect(md).toMatch(/\| mp-full \|.*\| TRƯỢT \(rõ\) \|/);
    expect(md).toContain('Tách thời gian từng bước');
  });
});
