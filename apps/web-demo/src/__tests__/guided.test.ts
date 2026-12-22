/**
 * The guided workout end to end in Node (R13 MS-11): the real engine and
 * session, fed by the fake camera that replays a preview set's joint data.
 */
import { describe, expect, it } from '@jest/globals';
import type { EngineSnapshot, PoseFrame } from '@gfe/core';
import { SetSession } from '@gfe/session';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { CUES, EXERCISES, SESSION_CONTENT } from '../lib/content';
import { lineToUtterance, VoiceQueue } from '../lib/voiceCore';
import { GuidedRun, type GuidedEvent } from '../lib/guidedRun';
import { ReplaySource } from '../lib/sources';
import {
  bestRep,
  cardPose,
  checkShareInput,
  clipWindow,
  countAt,
  frameAt,
  CLIP_MAX_MS,
  CLIP_MIN_MS,
  type ShareStats,
} from '../lib/share/reel';

const STATS: ShareStats = {
  exercise: 'squat',
  name: 'Squat',
  counted: 8,
  goodForm: 8,
  heldSec: null,
  tempo: { downMs: 1200, upMs: 900 },
  sets: 2,
  link: 'https://vansyson1308.github.io/gym-for-everyone/',
  challenge: null,
};

const APP = path.resolve(__dirname, '../..');
const ROOT = path.resolve(APP, '../..');

/**
 * A preview set's frames as scripts/prepare-assets.ts writes them (that
 * output is not in the repository): the set's dev clip from fixtures/,
 * inside its scoring window, from t 0, joints rounded to 4 decimals.
 */
function frames(id: string): PoseFrame[] {
  const { sets } = JSON.parse(
    readFileSync(path.join(APP, 'previewSets.json'), 'utf8')
  ) as { sets: Array<{ id: string; clip: string; exercise: string }> };
  const set = sets.find((x) => x.id === id)!;
  const base = path.join(ROOT, 'fixtures', set.exercise, set.clip);
  const labels = JSON.parse(readFileSync(`${base}.labels.json`, 'utf8')) as {
    window?: { fromMs: number; toMs: number };
  };
  const doc = JSON.parse(
    gunzipSync(readFileSync(`${base}.mp-full.landmarks.json.gz`)).toString(
      'utf8'
    )
  ) as { frames: PoseFrame[] };
  const w = labels.window;
  const kept = w
    ? doc.frames.filter((f) => f.t >= w.fromMs && f.t <= w.toMs)
    : doc.frames;
  const t0 = kept[0]?.t ?? 0;
  const r = (x: number) => Math.round(x * 10000) / 10000;
  return kept.map((f) => ({
    t: f.t - t0,
    lm: f.lm.map((p) => ({ x: r(p.x), y: r(p.y), v: r(p.v) })),
    src: f.src,
    width: f.width,
    height: f.height,
    mirrored: false,
  }));
}

function drive(run: GuidedRun, from: number, to: number, step = 33) {
  for (let t = from; t <= to; t += step) run.tick(t);
  return to;
}

describe('guided workout with the replay camera', () => {
  it('runs 2 squat sets: precheck, countdown, sets, rest, summary', () => {
    const events: GuidedEvent[] = [];
    const run = new GuidedRun({
      def: EXERCISES.squat!,
      plan: { sets: 2, reps: 4, restSec: 15 },
      locale: 'vi',
      source: new ReplaySource(frames('squat-clean')),
      onEvent: (e) => events.push(e),
    });
    expect(run.snapshot().workout.step).toBe('setup');
    run.begin(0);
    expect(run.snapshot().workout.step).toBe('precheck');
    // The still start pose passes the precheck after 1 s on its own.
    let t = drive(run, 0, 1500);
    expect(run.snapshot().workout.step).toBe('countdown');
    expect(run.snapshot().precheck.length).toBeGreaterThan(0);
    t = drive(run, t, t + 3100);
    expect(run.snapshot().workout.step).toBe('set');
    // 4 reps, then the set ends by itself.
    let guard = 0;
    while (run.snapshot().workout.step === 'set' && guard++ < 2000)
      t = drive(run, t + 33, t + 33);
    expect(run.snapshot().workout.step).toBe('rest');
    expect(run.snapshot().lastSet!.summary!.confirmedReps).toBe(4);
    t = drive(run, t, t + 15_000 + 3100);
    expect(run.snapshot().workout.step).toBe('set');
    guard = 0;
    while (run.snapshot().workout.step === 'set' && guard++ < 2000)
      t = drive(run, t + 33, t + 33);
    const snap = run.snapshot();
    expect(snap.workout.step).toBe('summary');
    expect(snap.workout.summary).toMatchObject({
      counted: 8,
      sets: [{ counted: 4 }, { counted: 4 }],
    });
    // squat-clean: every rep reaches depth, no shown fault.
    expect(snap.workout.summary!.goodForm).toBe(8);
    const flow = events
      .filter((e) => e.kind === 'flow')
      .map((e) => (e.kind === 'flow' ? e.cue.kind : ''));
    expect(flow).toEqual([
      'countdown',
      'countdown',
      'countdown',
      'go',
      'restStart',
      'restOver',
      'countdown',
      'countdown',
      'countdown',
      'go',
      'workoutDone',
    ]);
    const counts = events.flatMap((e) => (e.kind === 'line' ? [e.line] : []));
    // ADR-0020: each set is counted from its first rep, every number once.
    // The reps the engine still holds get the number alone; from the rep
    // that opens the set (ADR-0010) the line has its context.
    expect(counts.map((l) => l.rep)).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    const texts = counts.map((l) => l.text);
    expect(texts.slice(0, 2)).toEqual(['Một.', 'Hai.']);
    expect(texts.slice(4, 6)).toEqual(['Một.', 'Hai.']);
    expect(texts.filter((x) => x.startsWith('Bốn.'))).toHaveLength(2);
    expect(counts[3]!.id).toMatch(/^session\.done/);
    // The voice: each number clip starts once per set, in order, when its
    // line is produced (the queue never holds a count back, DESIGN §6.10).
    const clips: Array<{ clip: string; t: number }> = [];
    let now = 0;
    const ends: Array<{ t: number; done: () => void }> = [];
    const q = new VoiceQueue(
      {
        play: (part, onEnd) => {
          clips.push({ clip: part.clip, t: now });
          ends.push({ t: now + 450, done: onEnd });
        },
        stop: () => {
          ends.length = 0;
        },
      },
      () => now
    );
    for (const l of counts) {
      while (ends.length && ends[0]!.t <= l.t) {
        const e = ends.shift()!;
        now = e.t;
        e.done();
      }
      now = l.t;
      q.say(lineToUtterance(l, SESSION_CONTENT, CUES));
    }
    const nums = clips.filter((c) => c.clip.startsWith('num.'));
    expect(nums.map((c) => c.clip)).toEqual([
      'num.1',
      'num.2',
      'num.3',
      'num.4',
      'num.1',
      'num.2',
      'num.3',
      'num.4',
    ]);
    nums.forEach((c, i) => expect(c.t).toBe(counts[i]!.t));

    // R14-web MS-16: each set left its joint numbers and reps for the card.
    const reels = run.reels();
    expect(reels).toHaveLength(2);
    for (const r of reels) {
      expect(r.reps).toHaveLength(4);
      expect(r.frames.length).toBeGreaterThan(100);
      expect(
        r.frames.every((f) => f.xyv.every((x) => typeof x === 'number'))
      ).toBe(true);
      const win = clipWindow(r)!;
      expect(win.to - win.from).toBeGreaterThanOrEqual(CLIP_MIN_MS - 1);
      expect(win.to - win.from).toBeLessThanOrEqual(CLIP_MAX_MS);
      expect(cardPose(r)).not.toBeNull();
      expect(() => checkShareInput({ reel: r, stats: STATS })).not.toThrow();
      // R15-web: the card shows the top of the best rep (standing tall),
      // clearly above the bottom of that rep on real squat joints.
      const best = bestRep(r)!;
      const y = (f: { xyv: readonly number[] }) =>
        (f.xyv[3 * 11 + 1]! + f.xyv[3 * 12 + 1]!) / 2;
      expect(y(cardPose(r)!)).toBeLessThan(y(frameAt(r, best.bottomT)!) - 0.05);
      // ADR-0020: the replay clip counts 1, 2, 3, 4, each rep at its own
      // time, although the engine confirmed the first three in one frame.
      const steps: number[] = [];
      let prev = 0;
      for (const f of r.frames) {
        const n = countAt(r, f.t);
        if (n !== prev) steps.push(n - prev);
        prev = n;
      }
      expect(steps).toEqual([1, 1, 1, 1]);
    }
  });

  it('skip and stop work at every step', () => {
    const run = new GuidedRun({
      def: EXERCISES.pushup!,
      plan: { sets: 2, reps: 5, restSec: 30 },
      locale: 'vi',
      source: new ReplaySource(frames('pushup-hips')),
    });
    run.skip(0); // setup → precheck
    expect(run.snapshot().workout.step).toBe('precheck');
    run.skip(10); // precheck → countdown
    expect(run.snapshot().workout.step).toBe('countdown');
    run.skip(20); // countdown → set
    expect(run.snapshot().workout.step).toBe('set');
    drive(run, 20, 3000);
    run.skip(3000); // set ends early
    expect(run.snapshot().workout.step).toBe('rest');
    expect(run.snapshot().workout.results[0]!.skipped).toBe(true);
    run.skip(3100); // rest → countdown
    expect(run.snapshot().workout.step).toBe('countdown');
    run.stop(3200);
    expect(run.snapshot().workout.step).toBe('stopped');
    run.tick(99_000);
    expect(run.snapshot().workout.step).toBe('stopped');
  });

  it('a hold set ends at its target time', () => {
    const run = new GuidedRun({
      def: EXERCISES.plank!,
      plan: { sets: 1, holdSec: 10 },
      locale: 'vi',
      source: new ReplaySource(frames('plank')),
    });
    run.begin(0);
    let t = drive(run, 0, 1500);
    run.skip(t); // countdown → set now
    let guard = 0;
    while (run.snapshot().workout.step === 'set' && guard++ < 3000)
      t = drive(run, t + 33, t + 33);
    const s = run.snapshot();
    expect(s.workout.step).toBe('summary');
    expect(s.workout.summary!.heldMs!).toBeGreaterThanOrEqual(10_000);
  });
});

describe('pause, no unattended set, ending early (SQ-4)', () => {
  const start = (sets = 2, reps = 6) => {
    const run = new GuidedRun({
      def: EXERCISES.squat!,
      plan: { sets, reps, restSec: 15 },
      locale: 'vi',
      source: new ReplaySource(frames('squat-clean')),
    });
    run.begin(0);
    let t = drive(run, 0, 1500);
    t = drive(run, t, t + 3100);
    expect(run.snapshot().workout.step).toBe('set');
    return { run, t };
  };
  const toEnd = (run: GuidedRun, from: number) => {
    let t = from;
    let guard = 0;
    while (run.snapshot().workout.step === 'set' && guard++ < 3000)
      t = drive(run, t + 33, t + 33);
    return t;
  };

  it('a pause changes neither the count nor the number of the reps', () => {
    const plain = start();
    toEnd(plain.run, plain.t);
    const want = plain.run.snapshot().lastSet!.repHistory;

    const { run, t: t0 } = start();
    let t = drive(run, t0, t0 + 6000);
    const before = run.snapshot().session!.reps.shown;
    expect(before).toBeGreaterThan(0);
    run.pause(t);
    t = drive(run, t, t + 40_000);
    expect(run.snapshot().session!.reps.shown).toBe(before);
    expect(run.snapshot().workout.pause).toMatchObject({ reason: 'tap' });
    run.resume(t);
    t = drive(run, t, t + 3100);
    expect(run.snapshot().workout.pause).toBeNull();
    toEnd(run, t);
    const got = run.snapshot().lastSet!;
    expect(got.summary!.confirmedReps).toBe(6);
    got.repHistory.forEach((r, i) =>
      expect(Math.abs(r.durationMs - want[i]!.durationMs)).toBeLessThan(100)
    );
    expect(run.snapshot().workout.results).toHaveLength(1);
  });

  it('ending early keeps the reps of the set in progress', () => {
    const { run, t: t0 } = start();
    const t = drive(run, t0, t0 + 14_000);
    run.endNow(t, 'early');
    const s = run.snapshot().workout;
    expect(s.step).toBe('summary');
    expect(s.summary!.end).toBe('early');
    expect(s.summary!.counted).toBeGreaterThanOrEqual(3);
    expect(s.summary!.sets).toHaveLength(1);
    expect(run.events.filter((e) => e.kind === 'flow').at(-1)).toMatchObject({
      cue: { kind: 'go' },
    });
  });

  it('a set that has only just begun is not kept as a set of nothing', () => {
    const { run, t: t0 } = start(2, 3);
    let t = toEnd(run, t0);
    expect(run.snapshot().workout.step).toBe('rest');
    run.skip(t);
    t = drive(run, t, t + 3300);
    expect(run.snapshot().workout).toMatchObject({ step: 'set', setIndex: 1 });
    expect(run.progress()!.sets.map((x) => x.counted)).toEqual([3]);
  });

  it('a hold in progress is worth as much as the repetitions of a set', () => {
    const run = new GuidedRun({
      def: EXERCISES.plank!,
      plan: { sets: 2, holdSec: 30, restSec: 15 },
      locale: 'vi',
      source: new ReplaySource(frames('plank')),
    });
    run.begin(0);
    let t = drive(run, 0, 1500);
    t = drive(run, t, t + 3100);
    expect(run.progress()).toBeNull();
    drive(run, t, t + 9000);
    const now = run.snapshot().session!.hold!.heldMs;
    expect(now).toBeGreaterThan(3000);
    expect(run.progress()!.sets.map((x) => x.heldMs)).toEqual([now]);
  });

  it('ending right after the last target is reached is no early end', () => {
    const { run, t: t0 } = start(1, 3);
    let t = t0;
    while ((run.snapshot().session?.reps.confirmed ?? 0) < 3 && t < t0 + 60_000)
      run.tick((t += 33));
    run.tick((t += 33));
    expect(run.snapshot().workout.step).toBe('set');
    run.endNow(t, 'early');
    const s = run.snapshot().workout.summary!;
    expect(s.end).toBe('done');
    expect(s.counted).toBeGreaterThanOrEqual(3);
  });

  it('reps on the screen that were never confirmed are not lost in silence', () => {
    const { run, t: t0 } = start(1, 20);
    let t = t0;
    while ((run.snapshot().session?.reps.shown ?? 0) < 1 && t < t0 + 20_000)
      run.tick((t += 33));
    expect(run.snapshot().session!.reps).toMatchObject({
      shown: 1,
      confirmed: 0,
    });
    // Nothing worth keeping for later, but something to explain now.
    expect(run.progress()).toBeNull();
    run.endNow(t, 'early');
    expect(run.snapshot().workout).toMatchObject({
      step: 'summary',
      summary: { end: 'early', counted: 0, unconfirmed: 1 },
    });
  });

  it('nothing done, nothing kept; discomfort still gets its screen', () => {
    const a = start();
    a.run.endNow(a.t, 'early');
    expect(a.run.snapshot().workout.step).toBe('stopped');
    const b = start();
    b.run.endNow(b.t, 'discomfort');
    expect(b.run.snapshot().workout).toMatchObject({
      step: 'summary',
      summary: { end: 'discomfort', counted: 0, sets: [] },
    });
  });
});

describe('the page never says the piked-hips cue (PREREG-R19 D1)', () => {
  it('pushup.hipPike is silent in the bundled content', () => {
    const rule = (id: string) =>
      EXERCISES.pushup!.formRules.find((r) => r.id === id)!;
    expect(rule('pushup.hipPike').speak).toBe(false);
    expect(rule('pushup.hipSag').speak).not.toBe(false);
  });

  it('a session on the bundled push-up puts no line for it in the queue', () => {
    const session = new SetSession({
      def: EXERCISES.pushup!,
      content: SESSION_CONTENT,
      cues: CUES,
    });
    const snapshot = (t: number): EngineSnapshot => ({
      t,
      pose: 'ok',
      posture: 'ok',
      phase: null,
      view: 'side',
      viewMismatch: null,
      angles: {},
      reps: { total: 0, valid: 0, partial: 0 },
      lastRep: null,
      hold: { holding: false, heldMs: 0, breaks: 0 },
      activeFaults: [],
      armed: true,
    });
    session.update({ t: 0, events: [], snapshot: snapshot(0) });
    // Whatever the event says, the rule's own `speak: false` decides.
    for (const [t, announce] of [
      [500, false],
      [5000, true],
    ] as const) {
      const st = session.update({
        t,
        events: [
          {
            type: 'FORM_FAULT',
            t,
            ruleId: 'pushup.hipPike',
            severity: 'info',
            cueConcept: 'hips-down',
            value: 28,
            announce,
          },
        ],
        snapshot: snapshot(t),
      });
      expect(st.transcript).toEqual([]);
      expect(st.correction).toBeNull();
    }
  });
});
