/**
 * The guided workout end to end in Node (R13 MS-11): the real engine and
 * session, fed by the fake camera that replays a preview set's joint data.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { EXERCISES } from '../lib/content';
import { GuidedRun, type GuidedEvent } from '../lib/guidedRun';
import { toFrames, type PreviewData } from '../lib/preview';
import { ReplaySource } from '../lib/sources';

const DATA = path.resolve(__dirname, '../../public/data/preview');
const frames = (id: string) =>
  toFrames(
    JSON.parse(
      readFileSync(path.join(DATA, `${id}.json`), 'utf8')
    ) as PreviewData
  );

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
    const counts = events.filter((e) => e.kind === 'line');
    // Reps confirmed together when a set opens (ADR-0010) share one line:
    // the latest number. Each set ends with its last count.
    const texts = counts.map((e) => (e.kind === 'line' ? e.line.text : ''));
    expect(texts.filter((x) => x.startsWith('Bốn.'))).toHaveLength(2);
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
