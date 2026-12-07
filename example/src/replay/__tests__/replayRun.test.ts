import { describe, expect, it } from '@jest/globals';
import { squatFrames } from '../../../../packages/core/src/__tests__/helpers';
import { CUES, findExercise } from '../../content/exercises';
import { pipelineFrames } from '../frameSkip';
import { LandmarkRecorder } from '../landmarkExport';
import {
  parseManifest,
  runReplayClip,
  singleFlight,
  type ReplayFrameSource,
  type ReplayVideoFrame,
} from '../replayRun';

/** A fake native source that replays synthetic landmark frames. */
function fakeSource(
  frames: ReturnType<typeof squatFrames>,
  gapEvery = 0,
  noPersonPose = false
) {
  let i = 0;
  let closed = false;
  const source: ReplayFrameSource & { closed: () => boolean } = {
    async open(path) {
      return {
        path,
        durationMs: 5000,
        width: 720,
        height: 1280,
        rotation: 90,
        fps: 30,
      };
    },
    async next(): Promise<ReplayVideoFrame | undefined> {
      const f = frames[i];
      if (!f) return undefined;
      const index = i++;
      const noPerson = gapEvery > 0 && index % gapEvery === 0;
      return {
        index,
        tMs: f.t,
        decodeMs: 4,
        pose:
          noPerson && !noPersonPose
            ? undefined
            : {
                landmarks: f.lm.map((p) => ({
                  x: p.x,
                  y: p.y,
                  z: 0,
                  v: noPerson ? 0 : (p.v ?? 1),
                })),
                width: 720,
                height: 1280,
                mirrored: false,
                inferenceMs: 20 + (index % 3),
              },
      };
    },
    close() {
      closed = true;
    },
    closed: () => closed,
  };
  return source;
}

/** A clock that advances 10 ms per call. */
const clock = () => {
  let t = 1000;
  return () => (t += 10);
};

describe('replay runner', () => {
  it('counts reps through DemoSession like the camera demo does', async () => {
    const source = fakeSource(squatFrames({ reps: 3 }));
    const samples: unknown[] = [];
    const report = await runReplayClip(
      { id: 'clip-a', exercise: 'squat', file: 'a.mp4', detector: 'mlkit' },
      '/lab/a.mp4',
      findExercise('squat')!,
      CUES,
      source,
      { now: clock(), onSample: (s) => samples.push(s) }
    );
    expect(source.closed()).toBe(true);
    expect(report.reps.total).toBe(3);
    expect(report.repTimesMs).toHaveLength(3);
    // countT: the first rep was counted before the second confirmed it.
    expect(report.repCountMs).toHaveLength(3);
    expect(report.repCountMs[0]!).toBeLessThan(report.repTimesMs[0]!);
    expect(report.heldMs).toBe(0);
    expect(report.frames).toBe(report.framesWithPose);
    expect(report.video.rotation).toBe(90);
    expect(report.posture[0]).toMatchObject({ tMs: 0 });
    expect(report.posture.some((p) => p.posture === 'ok')).toBe(true);
    expect(report.perf.inferP50).toBe(21);
    expect(report.perf.decodeP50).toBe(4);
    expect(report.perf.detectFps).toBeGreaterThan(0);
    expect(samples.length).toBeGreaterThan(0);
    expect(samples[0]).toMatchObject({ src: 'replay' });
  });

  it('collects native step timings, delegate and stalls per clip (R08)', async () => {
    const base = fakeSource(squatFrames({ reps: 1 }));
    let drains = 0;
    const source: ReplayFrameSource = {
      ...base,
      timings: () => {
        drains++;
        // The first drain (right after open) is dropped by the runner.
        const v = drains === 1 ? 999 : 5;
        return JSON.stringify({
          replay: {
            delegate: 'cpu',
            fallback: 'create: RuntimeException: no GPU',
            steps: { yuv: [v, v], infer: [20] },
          },
        });
      },
    };
    let t = 1000;
    let n = 0;
    // One slow frame (> 700 ms round trip) among fast ones.
    const now = () => {
      n++;
      t += n === 40 ? 800 : 10;
      return t;
    };
    const report = await runReplayClip(
      {
        id: 'clip-t',
        exercise: 'squat',
        file: 't.mp4',
        detector: 'mp-lite-gpu',
      },
      '/lab/t.mp4',
      findExercise('squat')!,
      CUES,
      source,
      { now }
    );
    expect(report.perf.delegate).toBe('cpu');
    expect(report.perf.fallback).toMatch(/no GPU/);
    expect(report.perf.steps.yuv?.p50).toBe(5);
    expect(report.perf.steps.yuv?.n).toBeGreaterThan(0);
    expect(report.perf.stalls700).toBe(1);
    expect(report.perf.maxFrameMs).toBeGreaterThanOrEqual(800);
  });

  it('reports every form fault onset with its time, spoken or not', async () => {
    const report = await runReplayClip(
      { id: 'clip-f', exercise: 'squat', file: 'f.mp4', detector: 'mlkit' },
      '/lab/f.mp4',
      findExercise('squat')!,
      CUES,
      fakeSource(squatFrames({ reps: 2, bottomTorso: 78 })),
      { now: clock() }
    );
    const lean = report.faultEvents.filter(
      (e) => e.ruleId === 'squat.torsoLean'
    );
    expect(lean.length).toBeGreaterThan(0);
    // squat.torsoLean is silent since R06 (docs/FAULT_TAXONOMY.md).
    expect(lean.every((e) => !e.announce)).toBe(true);
    expect(
      report.faults.find((f) => f.ruleId === 'squat.torsoLean')?.count
    ).toBe(lean.length);
  });

  it('keeps frames without a person and closes the source on errors', async () => {
    const gaps = fakeSource(squatFrames({ reps: 1 }), 4);
    const r = await runReplayClip(
      { id: 'b', exercise: 'squat', file: 'b.mp4', detector: 'mlkit' },
      '/lab/b.mp4',
      findExercise('squat')!,
      CUES,
      gaps,
      { now: clock() }
    );
    expect(r.framesWithPose).toBeLessThan(r.frames);

    // MT-4: the native detector returns an all-invisible pose when it ran but
    // found no person; such frames count as no person but keep their time.
    const empty = await runReplayClip(
      { id: 'e', exercise: 'squat', file: 'e.mp4', detector: 'mlkit' },
      '/lab/e.mp4',
      findExercise('squat')!,
      CUES,
      fakeSource(squatFrames({ reps: 1 }), 4, true),
      { now: clock() }
    );
    expect(empty.framesWithPose).toBe(r.framesWithPose);
    expect(empty.reps.total).toBe(r.reps.total);
    expect(empty.perf.inferP50).not.toBeNull();

    const broken = fakeSource(squatFrames({ reps: 1 }));
    broken.next = async () => {
      throw new Error('decoder failed');
    };
    await expect(
      runReplayClip(
        { id: 'c', exercise: 'squat', file: 'c.mp4', detector: 'mlkit' },
        '/lab/c.mp4',
        findExercise('squat')!,
        CUES,
        broken
      )
    ).rejects.toThrow('decoder failed');
    expect(broken.closed()).toBe(true);
  });

  it('parses and validates the replay manifest', () => {
    expect(
      parseManifest('{"clips":[{"id":"x","exercise":"squat","file":"x.mp4"}]}')
        .clips
    ).toEqual([
      { id: 'x', exercise: 'squat', file: 'x.mp4', detector: 'mlkit' },
    ]);
    expect(
      parseManifest(
        '{"clips":[{"id":"x@mp-lite","exercise":"squat","file":"x.mp4","detector":"mp-lite"}]}'
      ).clips[0]!.detector
    ).toBe('mp-lite');
    expect(() =>
      parseManifest(
        '{"clips":[{"id":"x","exercise":"squat","file":"x.mp4","detector":"yolo"}]}'
      )
    ).toThrow('unknown detector');
    expect(() => parseManifest('{}')).toThrow('"clips"');
    expect(() =>
      parseManifest(
        '{"clips":[{"id":"x","exercise":"squat","file":"../x.mp4"}]}'
      )
    ).toThrow('clip 0');
  });

  it('records every decoded frame in the fixture format', async () => {
    const def = findExercise('squat')!;
    const frames = squatFrames({ reps: 3 });
    const recorder = new LandmarkRecorder('mediapipe');
    const report = await runReplayClip(
      { id: 'r', exercise: 'squat', file: 'r.mp4', detector: 'mp-full' },
      '/lab/r.mp4',
      def,
      CUES,
      fakeSource(frames, 5),
      { now: clock(), detector: 'mediapipe', recorder }
    );
    expect(report.detectorId).toBe('mp-full');
    expect(recorder.length).toBe(frames.length);
    const doc = recorder.build({
      id: 'r',
      exercise: 'squat',
      detector: 'mp-full',
      extractor: { tool: 'x', model: 'y' },
      video: { width: 720, height: 1280, rotation: 90, fps: 30 },
    });
    expect(doc.frames[0]!.lm).toHaveLength(33);
    expect(doc.frames[0]!.src).toBe('mediapipe');
    // Frame 0 had no pose (gap every 5): all unseen, video size kept.
    expect(doc.frames[0]!.lm.every((l) => l.v === 0)).toBe(true);
    expect(doc.frames[0]!.width).toBe(720);
    expect(doc.frames[1]!.lm[11]!.v).toBeGreaterThan(0);
  });
});

describe('one replay run per manifest (R07)', () => {
  it('joins the run in progress instead of starting a second one', async () => {
    let starts = 0;
    let finish: (n: number) => void = () => {};
    const start = () => {
      starts++;
      return new Promise<number>((r) => (finish = r));
    };
    const a = singleFlight('replay:test.json', start);
    // A remount after the activity is recreated asks again.
    const b = singleFlight('replay:test.json', start);
    expect(b).toBe(a);
    expect(starts).toBe(1);
    finish(7);
    await expect(b).resolves.toBe(7);
    // Still one run for the life of the runtime, even after it ended.
    expect(singleFlight('replay:test.json', start)).toBe(a);
    expect(starts).toBe(1);
    singleFlight('replay:other.json', start);
    expect(starts).toBe(2);
  });
});

describe('G6 frame-skip replay (R10)', () => {
  /** A source that restarts on open and can decode without detecting. */
  function skipSource(frames: ReturnType<typeof squatFrames>, drift = false) {
    let i = 0;
    let opens = 0;
    const detected: number[] = [];
    const frame = (detect: boolean): ReplayVideoFrame | undefined => {
      const f = frames[i];
      if (!f) return undefined;
      const index = i++;
      // `drift`: the second decode pass gives other times (must be caught).
      const tMs = drift && opens > 1 ? f.t + 7 : f.t;
      if (!detect) return { index, tMs, decodeMs: 3 };
      detected.push(index);
      return {
        index,
        tMs,
        decodeMs: 3,
        pose: {
          landmarks: f.lm.map((p) => ({ x: p.x, y: p.y, z: 0, v: p.v ?? 1 })),
          width: 720,
          height: 1280,
          mirrored: false,
          inferenceMs: 20,
        },
      };
    };
    const source: ReplayFrameSource = {
      async open(path) {
        i = 0;
        opens++;
        return {
          path,
          durationMs: 5000,
          width: 720,
          height: 1280,
          rotation: 0,
          fps: 30,
        };
      },
      next: async () => frame(true),
      skip: async () => frame(false),
      close() {},
    };
    return { source, detected };
  }

  it('detects only the frames the pipeline takes, at their video times', async () => {
    const frames = squatFrames({ reps: 3 });
    const { source, detected } = skipSource(frames);
    const recorder = new LandmarkRecorder('mediapipe');
    const report = await runReplayClip(
      {
        id: 'g6',
        exercise: 'squat',
        file: 'a.mp4',
        detector: 'mp-full',
        g6: '10',
      },
      '/lab/a.mp4',
      findExercise('squat')!,
      CUES,
      source,
      { now: clock(), detector: 'mediapipe', recorder }
    );
    const expected = pipelineFrames(
      frames.map((f) => Math.round(f.t)),
      30,
      78
    );
    expect(detected).toEqual(expected);
    expect(report.frames).toBe(expected.length);
    expect(report.g6).toEqual({
      level: '10',
      decoded: frames.length,
      detected: expected.length,
    });
    const doc = recorder.build({
      id: 'g6',
      exercise: 'squat',
      detector: 'mp-full',
      extractor: { tool: 'test', model: 'test' },
      video: { width: 720, height: 1280, rotation: 0, fps: 30 },
    });
    expect(doc.frames.map((f) => f.t)).toEqual(
      expected.map((i) => Math.round(frames[i]!.t))
    );
    // About a third of the frames at 30 fps; the reps are still counted.
    expect(expected.length).toBeLessThan(frames.length / 2.5);
    expect(report.reps.total).toBe(3);
  });

  it('fails when the two decode passes disagree', async () => {
    const { source } = skipSource(squatFrames({ reps: 1 }), true);
    await expect(
      runReplayClip(
        {
          id: 'g6',
          exercise: 'squat',
          file: 'a.mp4',
          detector: 'mp-full',
          g6: '15',
        },
        '/lab/a.mp4',
        findExercise('squat')!,
        CUES,
        source,
        { now: clock(), detector: 'mediapipe' }
      )
    ).rejects.toThrow(/G6 decode differs/);
  });

  it('parses the g6 level of a manifest clip', () => {
    const m = parseManifest(
      JSON.stringify({
        clips: [
          {
            id: 'a',
            exercise: 'squat',
            file: 'a.mp4',
            detector: 'mp-full',
            g6: '7.5',
          },
        ],
      })
    );
    expect(m.clips[0]!.g6).toBe('7.5');
    expect(() =>
      parseManifest(
        JSON.stringify({
          clips: [{ id: 'a', exercise: 'squat', file: 'a.mp4', g6: '5' }],
        })
      )
    ).toThrow(/g6/);
  });
});
