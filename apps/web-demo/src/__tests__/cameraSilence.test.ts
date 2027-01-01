/** Simulated transport only: existing preview joints, not a live camera. */
import { describe, expect, it } from '@jest/globals';
import type { PoseFrame } from '@gfe/core';
import { EXERCISES } from '../lib/content';
import { GuidedRun } from '../lib/guidedRun';
import { ReplaySource, type FrameSource, type Sample } from '../lib/sources';
import { frames } from './helpers';

class ScriptCamera implements FrameSource {
  readonly kind = 'camera' as const;
  mode: 'pose' | 'null' | 'silent' = 'pose';
  every = 33;
  private last = -Infinity;
  constructor(private readonly pose: PoseFrame) {}
  aspect() {
    return this.pose.width / this.pose.height;
  }
  poll(now: number): Sample[] {
    if (this.mode === 'silent' || now - this.last < this.every) return [];
    this.last = now;
    return [
      { t: now, frame: this.mode === 'null' ? null : { ...this.pose, t: now } },
    ];
  }
  startSet() {}
  idle() {}
  ended() {
    return false;
  }
  luma() {
    return 0.5;
  }
  close() {}
}

function setup() {
  const camera = new ScriptCamera(frames('plank')[0]!);
  const run = new GuidedRun({
    def: EXERCISES.plank!,
    plan: { sets: 2, holdSec: 40, restSec: 15 },
    locale: 'vi',
    source: camera,
  });
  let t = 0;
  const advance = (ms: number) => {
    const end = t + ms;
    while (t < end) {
      t += 33;
      run.tick(t);
    }
  };
  run.begin(t);
  return { camera, run, advance, now: () => t };
}

describe('live source that goes silent', () => {
  it('stops a hold, clears stale pose, then recovers without crediting silence', () => {
    const { camera, run, advance, now } = setup();
    advance(9000);
    expect(run.snapshot().workout.step).toBe('set');
    const held = run.snapshot().session!.hold!.heldMs;
    expect(held).toBeGreaterThan(2000);
    camera.mode = 'silent';
    advance(4000);
    const dark = run.snapshot();
    expect(dark.frame).toBeNull();
    expect(dark.cameraStalled).toBe(true);
    expect(dark.session!.support.fps).toBeNull();
    expect(dark.session!.hold!.stopped).toBe(true);
    expect(dark.session!.hold!.heldMs).toBe(held);
    camera.mode = 'pose';
    advance(1800);
    const again = run.snapshot();
    expect(again.frame).not.toBeNull();
    expect(again.cameraStalled).toBe(false);
    expect(again.session!.hold!.heldMs - held).toBeGreaterThan(500);
    expect(again.session!.hold!.heldMs - held).toBeLessThan(2000);
    run.finishSet(now());
    expect(run.snapshot().lastSet!.summary!.blind.person).toBeGreaterThan(3500);
  });

  it.each([600, 800])(
    'does not credit a %i ms confirmed transport gap',
    (gap) => {
      const { camera, run, advance } = setup();
      advance(9000);
      const before = run.snapshot().session!.hold!.heldMs;
      camera.mode = 'silent';
      advance(gap);
      camera.mode = 'pose';
      advance(1000);
      expect(run.snapshot().session!.hold!.heldMs - before).toBeLessThan(1100);
    }
  );

  it('does not turn a silent precheck into a completed readiness hold', () => {
    const { camera, run, advance } = setup();
    advance(600);
    expect(run.snapshot().workout.step).toBe('precheck');
    camera.mode = 'silent';
    advance(3000);
    expect(run.snapshot().frame).toBeNull();
    expect(run.snapshot().heldMs).toBe(0);
    camera.mode = 'pose';
    advance(400);
    expect(run.snapshot().workout.step).toBe('precheck');
    advance(1500);
    expect(run.snapshot().workout.step).toBe('countdown');
  });

  it('a camera gap across countdown never counts an unseen hold', () => {
    const { camera, run, advance, now } = setup();
    advance(1800);
    expect(run.snapshot().workout.step).toBe('countdown');
    camera.mode = 'silent';
    advance(4000);
    expect(run.snapshot().workout.step).toBe('set');
    expect(run.snapshot().session!.hold!.heldMs).toBe(0);
    expect(run.snapshot().session!.elapsedMs).toBeLessThanOrEqual(
      now() - run.workout.stepStart()
    );
    camera.mode = 'pose';
    advance(1500);
    expect(run.snapshot().session!.hold!.heldMs).toBeGreaterThan(500);
    expect(run.snapshot().session!.hold!.heldMs).toBeLessThan(1500);
  });

  it('a slow but delivering source is not treated as silence', () => {
    const { camera, run, advance } = setup();
    camera.every = 200;
    advance(9000);
    expect(run.snapshot().frame).not.toBeNull();
    expect(run.snapshot().cameraStalled).toBe(false);
    expect(run.snapshot().session!.hold!.heldMs).toBeGreaterThan(1000);
  });

  it('delivered nulls stop the hold but are not a transport failure', () => {
    const { camera, run, advance } = setup();
    advance(9000);
    const held = run.snapshot().session!.hold!.heldMs;
    camera.mode = 'null';
    advance(4000);
    const s = run.snapshot();
    expect(s.cameraStalled).toBe(false);
    expect(s.session!.hold!.stopped).toBe(true);
    expect(s.session!.hold!.heldMs).toBe(held);
    expect(s.session!.support.fps).toBeGreaterThan(20);
  });

  it('does not feed absence during a deliberate pause or rest', () => {
    const { camera, run, advance, now } = setup();
    advance(9000);
    const before = run.snapshot().session!;
    run.pause(now());
    camera.mode = 'silent';
    advance(5000);
    expect(run.snapshot().workout.pause?.reason).toBe('tap');
    expect(run.snapshot().session).toEqual(before);
    expect(run.snapshot().cameraStalled).toBe(true);
    camera.mode = 'pose';
    run.resume(now());
    advance(3300);
    expect(run.snapshot().workout.pause).toBeNull();
    expect(run.snapshot().cameraStalled).toBe(false);
    expect(
      run.snapshot().session!.hold!.heldMs - before.hold!.heldMs
    ).toBeLessThan(500);
    run.finishSet(now());
    const rest = run.snapshot().lastSet;
    camera.mode = 'silent';
    advance(16000);
    expect(run.snapshot().workout.step).toBe('rest');
    expect(run.snapshot().lastSet).toEqual(rest);
    expect(run.snapshot().session).toBeNull();
  });

  it('abandons unfinished cycles without adding a rep during silence or static recovery', () => {
    const poses = frames('squat-clean');
    const replay = new ReplaySource(poses);
    let mode: 'clip' | 'silent' | 'top' = 'clip';
    const camera: FrameSource = {
      kind: 'camera',
      aspect: () => replay.aspect(),
      poll: (t) =>
        mode === 'clip'
          ? replay.poll(t)
          : mode === 'silent'
            ? []
            : [{ t, frame: { ...poses[0]!, t } }],
      startSet: (t) => replay.startSet(t),
      idle: (t) => replay.idle(t),
      ended: () => false,
      luma: () => 0.5,
      close: () => {},
    };
    const run = new GuidedRun({
      def: EXERCISES.squat!,
      plan: { sets: 1, reps: 10 },
      locale: 'en',
      source: camera,
    });
    let t = 0;
    run.begin(t);
    while ((run.snapshot().session?.reps.confirmed ?? 0) < 1 && t < 40000)
      run.tick((t += 33));
    const counted = run.snapshot().session!.reps.confirmed;
    expect(counted).toBeGreaterThan(0);
    mode = 'silent';
    for (const until = t + 4000; t < until;) run.tick((t += 33));
    expect(run.snapshot().cameraStalled).toBe(true);
    expect(run.snapshot().session!.reps.confirmed).toBe(counted);
    mode = 'top';
    for (const until = t + 2500; t < until;) run.tick((t += 33));
    expect(run.snapshot().cameraStalled).toBe(false);
    expect(run.snapshot().session!.reps.confirmed).toBe(counted);
    mode = 'clip';
    replay.startSet(t);
    for (
      const until = t + 35000;
      t < until && (run.snapshot().session?.reps.confirmed ?? 0) <= counted;
    )
      run.tick((t += 33));
    expect(run.snapshot().session!.reps.confirmed).toBeGreaterThan(counted);
    run.finishSet(t);
    expect(run.snapshot().lastSet!.summary!.blind.person).toBeGreaterThan(3500);
  });
});
