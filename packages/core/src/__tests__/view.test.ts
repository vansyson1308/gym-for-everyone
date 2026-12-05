import { describe, expect, it } from '@jest/globals';
import { ExerciseEngine, type EngineEvent } from '../engine';
import type { PoseFrame } from '../pose';
import { frontBody, renderSequence } from '../synth';
import { ViewMonitor } from '../view';
import { squatBody, squatDef, squatFrames } from './helpers';

function frontStanding(ms: number, startT = 0): PoseFrame[] {
  return renderSequence(
    () => frontBody({ hip: { x: 0.28, y: 0.5 } }),
    ms,
    {},
    { fps: 30, seed: 2, startT }
  );
}

function sideStanding(ms: number, startT: number): PoseFrame[] {
  return renderSequence(
    () => squatBody(178, 5),
    ms,
    { mirrorFarSide: 0.5 },
    { fps: 30, seed: 4, startT }
  );
}

function run(frames: PoseFrame[], def = squatDef()) {
  const engine = new ExerciseEngine(def);
  const events: EngineEvent[] = [];
  for (const f of frames) events.push(...engine.process(f));
  return { engine, events };
}

describe('ViewMonitor', () => {
  it('needs a sustained, consistent wrong view before reporting it', () => {
    const m = new ViewMonitor('side');
    const changes = [];
    for (let t = 0; t <= 3000; t += 33) changes.push(m.update(t, 'front'));
    const first = changes.findIndex((c) => c !== null);
    // Not before ~1.5 s of evidence.
    expect(first * 33).toBeGreaterThanOrEqual(1500);
    expect(changes[first]).toEqual({ type: 'mismatch', detected: 'front' });
    expect(m.mismatch).toBe('front');
  });

  it('ignores undecided frames and a minority of wrong ones', () => {
    const m = new ViewMonitor('side');
    for (let t = 0; t <= 5000; t += 33) {
      const v = t % 330 === 0 ? 'front' : t % 2 ? null : 'side';
      expect(m.update(t, v)).toBeNull();
    }
    const quiet = new ViewMonitor('front');
    for (let t = 0; t <= 5000; t += 33)
      expect(quiet.update(t, null)).toBeNull();
  });

  it('clears once the right view is back, and resets', () => {
    const m = new ViewMonitor('front');
    let t = 0;
    for (; t <= 3000; t += 33) m.update(t, 'side');
    expect(m.mismatch).toBe('side');
    let ok = null;
    for (; t <= 7000 && !ok; t += 33) ok = m.update(t, 'front');
    expect(ok).toEqual({ type: 'ok' });
    expect(m.mismatch).toBeNull();
    for (; t <= 10000; t += 33) m.update(t, 'side');
    m.reset();
    expect(m.mismatch).toBeNull();
  });
});

describe('ExerciseEngine — camera view', () => {
  it('warns when a side exercise is filmed from the front, gate closed', () => {
    const { engine, events } = run(frontStanding(4000));
    const mismatch = events.filter((e) => e.type === 'VIEW_MISMATCH');
    expect(mismatch).toEqual([
      expect.objectContaining({ expected: 'side', detected: 'front' }),
    ]);
    expect(engine.snapshot().viewMismatch).toBe('front');
    expect(events.some((e) => e.type === 'REP_DONE')).toBe(false);
  });

  it('reports VIEW_OK when the phone is moved to the side', () => {
    const frames = [...frontStanding(3000), ...sideStanding(4000, 3033)];
    const { engine, events } = run(frames);
    const types = events
      .filter((e) => e.type === 'VIEW_MISMATCH' || e.type === 'VIEW_OK')
      .map((e) => e.type);
    expect(types).toEqual(['VIEW_MISMATCH', 'VIEW_OK']);
    expect(engine.snapshot().viewMismatch).toBeNull();
  });

  it('stays quiet in the right view', () => {
    const { events } = run(squatFrames({ reps: 3 }));
    expect(events.some((e) => e.type === 'VIEW_MISMATCH')).toBe(false);
  });
});
