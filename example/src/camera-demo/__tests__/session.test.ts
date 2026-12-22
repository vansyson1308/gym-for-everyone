import { describe, expect, it } from '@jest/globals';
import type { PoseFrame } from '@gfe/core';
import {
  frontBody,
  lerp,
  renderSequence,
  repProfile,
  sideBody,
} from '../../../../packages/core/src/synth';
import { squatFrames } from '../../../../packages/core/src/__tests__/helpers';
import { CUES, findExercise } from '../../content/exercises';
import { CUE_SHOW_MS, DemoSession } from '../session';

function drive(session: DemoSession, frames: PoseFrame[]) {
  return frames.map((f) => session.handle(f, f.t));
}

const plank = (sag: number) =>
  sideBody({
    ankle: { x: 0.08, y: 0.7 },
    facing: 1,
    shin: 80,
    thigh: 80 + sag,
    torso: 80 - sag,
    upperArm: 180,
    forearm: 90,
  });

describe('DemoSession', () => {
  it('counts squats from the content definition', () => {
    const s = new DemoSession(findExercise('squat')!, CUES);
    const states = drive(s, squatFrames({ reps: 3 }));
    expect(states[states.length - 1]!.snapshot.reps.total).toBe(3);
    expect(s.summary().reps.valid).toBe(3);
  });

  it('shows the provisional count until the set opens (R11)', () => {
    const s = new DemoSession(findExercise('squat')!, CUES);
    const states = drive(s, squatFrames({ reps: 3 }));
    const first = states.findIndex((x) => x.pending !== null);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(states[first]!.pending).toBe(1);
    // Shown before the confirmed count moves, then replaced by it.
    expect(states[first]!.snapshot.reps.total).toBe(0);
    expect(states[states.length - 1]!.pending).toBeNull();
    s.reset();
    expect(s.handle(null, 0).pending).toBeNull();
  });

  it('shows the Vietnamese cue of a form fault, then clears it', () => {
    const s = new DemoSession(findExercise('plank')!, CUES, 'vi');
    // Hips sag 18° (plank.hipSag, warn, > 12°) between 2 s and 4 s.
    const frames = renderSequence(
      (t) => (t > 2000 && t < 4000 ? plank(18) : plank(0)),
      4000 + CUE_SHOW_MS + 2000,
      { mirrorFarSide: 0.5 }
    );
    const states = drive(s, frames);
    const shown = states.find((st) => st.message?.kind === 'cue');
    expect(shown?.message).toMatchObject({
      kind: 'cue',
      text: CUES['hips-up']!.vi,
      severity: 'warn',
    });
    // Gone after CUE_SHOW_MS once nothing new happens.
    const last = states[states.length - 1]!;
    const shownAt = states.indexOf(shown!);
    expect(states.length - shownAt).toBeGreaterThan((CUE_SHOW_MS / 1000) * 30);
    expect(last.message).toBeNull();
    expect(s.faultList()[0]).toMatchObject({
      ruleId: 'plank.hipSag',
      cue: CUES['hips-up']!.vi,
    });
  });

  it('records a silent fault without showing it (speak: false, R06)', () => {
    const s = new DemoSession(findExercise('squat')!, CUES, 'vi');
    // squat.torsoLean is not reliable in 2D (docs/FAULT_TAXONOMY.md).
    const states = drive(s, squatFrames({ reps: 2, bottomTorso: 78 }));
    expect(states.some((st) => st.message?.kind === 'cue')).toBe(false);
    expect(s.faultList()[0]).toMatchObject({ ruleId: 'squat.torsoLean' });
  });

  it('lists pushup.hipPike but never shows it as a cue (PREREG-R19 D1)', () => {
    // Side-view push-up pivoting on the feet; `sag` bends the body at the
    // hips (positive: hips low, negative: hips piked).
    const scale = 0.7;
    const ankle = { x: 0.06, y: 0.75 };
    const len = 0.66 * scale;
    const wristX = ankle.x + Math.sin((65.9 * Math.PI) / 180) * len;
    const pushups = (sag: number) =>
      renderSequence(
        (t) => {
          const theta = lerp(65.9, 78.8, repProfile(t, 4, 2000, 600, 1000));
          return sideBody({
            ankle,
            facing: 1,
            shin: theta,
            thigh: theta + sag,
            torso: theta - sag,
            wristTarget: { x: wristX, y: ankle.y },
            scale,
          });
        },
        1000 + 4 * 2600 + 1500,
        { mirrorFarSide: 0.5 },
        { fps: 30, noise: 0.002, seed: 3 }
      );
    const piked = new DemoSession(findExercise('pushup')!, CUES, 'vi');
    const states = drive(piked, pushups(-28));
    expect(states.some((st) => st.message?.kind === 'cue')).toBe(false);
    expect(piked.faultList().map((f) => f.ruleId)).toEqual(['pushup.hipPike']);
    expect(piked.summary().reps.total).toBe(4);
    // The same push-ups with sagging hips do show their cue.
    const sagging = new DemoSession(findExercise('pushup')!, CUES, 'vi');
    const shown = drive(sagging, pushups(22)).find(
      (st) => st.message?.kind === 'cue'
    );
    expect(shown?.message).toMatchObject({ text: CUES['hips-up']!.vi });
  });

  it('uses English cues when the app language is English', () => {
    const s = new DemoSession(findExercise('squat')!, CUES, 'en');
    expect(s.cueText('knees-out')).toBe(CUES['knees-out']!.en);
    s.setLocale('vi');
    expect(s.cueText('knees-out')).toBe(CUES['knees-out']!.vi);
    expect(s.cueText('unknown-concept')).toBe('unknown-concept');
  });

  it('keeps a danger cue on screen over lower-priority messages', () => {
    const s = new DemoSession(findExercise('plank')!, CUES);
    const frames = renderSequence(
      (t) => (t > 2000 && t < 6000 ? plank(32) : plank(0)),
      7000,
      { mirrorFarSide: 0.5 }
    );
    const states = drive(s, frames);
    const danger = states.findIndex(
      (st) => st.message?.kind === 'cue' && st.message.severity === 'danger'
    );
    expect(danger).toBeGreaterThan(0);
    expect(states[danger]!.message).toMatchObject({
      text: CUES['hips-up-now']!.vi,
    });
    // Nothing replaces it while it is shown.
    for (let i = danger; i < states.length; i++) {
      const m = states[i]!.message;
      if (m === null) break;
      expect(m.kind === 'cue' && m.severity === 'danger').toBe(true);
    }
  });

  it('asks the user back into frame when the pose is lost', () => {
    const s = new DemoSession(findExercise('squat')!, CUES);
    const frames = squatFrames({ reps: 1 }).slice(0, 40);
    drive(s, frames);
    let last = s.handle(null, 2000);
    for (let t = 2033; t < 2700; t += 33) last = s.handle(null, t);
    expect(last.message).toMatchObject({
      kind: 'status',
      key: 'camera.backInFrame',
    });
    const back = s.handle({ ...frames[0]!, t: 2800 }, 2800);
    expect(back.message).toBeNull();
    s.reset();
    expect(s.engine.snapshot().reps.total).toBe(0);
  });

  it('asks to move the phone when the camera view is wrong', () => {
    // Lunge needs a side view (squat also accepts front since ADR-0004).
    const s = new DemoSession(findExercise('lunge')!, CUES);
    const front = renderSequence(
      () => frontBody({ hip: { x: 0.28, y: 0.5 } }),
      3000,
      {},
      { fps: 30, seed: 2 }
    );
    const states = drive(s, front);
    const last = states[states.length - 1]!;
    expect(last.message).toMatchObject({
      kind: 'status',
      key: 'camera.viewSide',
    });
    expect(last.snapshot.viewMismatch).toBe('front');
    // Back to a side view: the message goes away and squats count again.
    const side = squatFrames({ reps: 2 }).map((f) => ({ ...f, t: f.t + 3100 }));
    const after = drive(s, side);
    expect(after.some((x) => x.events.some((e) => e.type === 'VIEW_OK'))).toBe(
      true
    );
    expect(after[after.length - 1]!.message).toBeNull();
    expect(after[after.length - 1]!.snapshot.reps.total).toBe(2);
  });

  it('asks for a front view on a front exercise filmed from the side', () => {
    const s = new DemoSession(findExercise('lateral-raise')!, CUES, 'en');
    const states = drive(
      s,
      squatFrames({ reps: 1 }).filter((f) => f.t <= 3000)
    );
    expect(states[states.length - 1]!.message).toMatchObject({
      key: 'camera.viewFront',
    });
  });
});
