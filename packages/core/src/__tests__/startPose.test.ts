/**
 * R11 (ADR-0011, QC-R10 "Quyết định PM" mục 1 và 3): start posture in body
 * units through the engine, provisional counts, the noise measured while
 * the person holds the start posture before the coach's "go", and the
 * pose-source check of body units.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { CycleTrace } from '../counter';
import { ExerciseEngine, type EngineEvent } from '../engine';
import type { ExerciseDef } from '../exercise';
import { SOURCE_JOINTS, sourceSupport } from '../sources';
import { JOINT_INDEX } from '../joints';
import { squatFrames } from './helpers';

const ROOT = path.resolve(__dirname, '../../../..');
const content = (id: string): ExerciseDef =>
  JSON.parse(
    readFileSync(path.join(ROOT, `content/exercises/${id}.json`), 'utf8')
  );

function run(
  def: ExerciseDef,
  frames: ReturnType<typeof squatFrames>,
  armAt?: number
) {
  const traces: CycleTrace[] = [];
  const engine = new ExerciseEngine(def, {
    armed: armAt === undefined,
    onCycle: (c) => traces.push(c),
  });
  const events: EngineEvent[] = [];
  for (const f of frames) {
    if (armAt !== undefined && !engine.armed && f.t >= armAt) engine.arm(f.t);
    events.push(...engine.process(f));
  }
  return { engine, events, traces };
}

const types = (events: EngineEvent[]) =>
  events
    .filter((e) => e.type.startsWith('REP_'))
    .map((e) =>
      e.type === 'REP_DONE'
        ? `DONE ${e.rep.index}`
        : e.type === 'REP_PENDING'
          ? `PENDING ${e.shown}`
          : e.type === 'REP_CANCELLED'
            ? `CANCEL ${e.shown}`
            : e.type
    );

describe('ExerciseEngine: provisional count (R11)', () => {
  it('shows each held rep at once, then confirms it when the set opens', () => {
    const { events, engine } = run(content('squat'), squatFrames({ reps: 4 }));
    const seq = types(events);
    // Rep 1 is shown when it ends (pending), well before the set opens.
    expect(seq[0]).toBe('PENDING 1');
    expect(seq.filter((s) => s.startsWith('CANCEL'))).toEqual([]);
    expect(seq.filter((s) => s.startsWith('DONE'))).toEqual([
      'DONE 1',
      'DONE 2',
      'DONE 3',
      'DONE 4',
    ]);
    expect(engine.summary().reps.total).toBe(4);
    const firstPending = events.find((e) => e.type === 'REP_PENDING')!;
    const firstDone = events.find((e) => e.type === 'REP_DONE')!;
    expect(firstPending.t).toBeLessThan(firstDone.t);
  });

  it('cancels a lone dip (picking something up)', () => {
    const { events, engine } = run(
      content('squat'),
      squatFrames({ reps: 1, tailMs: 5000 })
    );
    expect(types(events)).toEqual(['PENDING 1', 'CANCEL 0']);
    expect(engine.summary().reps.total).toBe(0);
  });
});

describe('ExerciseEngine: noise measured before the "go" (R11)', () => {
  it('a 1 s hold before arm() gives the first cycle a measured jitter', () => {
    // 1 s of posture acceptance + 1 s settle (NOISE_SETTLE_MS) + 1 s hold.
    const frames = squatFrames({ reps: 3, leadMs: 3000, noise: 0.002 });
    const held = run(content('squat'), frames, 3000);
    expect(Number.isFinite(held.traces[0]!.jitter)).toBe(true);
    // Counting from the start without a hold: not measured yet.
    const cold = run(content('squat'), squatFrames({ reps: 3, leadMs: 300 }));
    expect(cold.traces[0]!.jitter).toBeNaN();
    expect(held.engine.summary().reps.total).toBe(3);
  });
});

describe('ExerciseEngine: body units and the source check (R11)', () => {
  it('traces the start ratio of a declared start posture', () => {
    const base = content('squat');
    const def: ExerciseDef = {
      ...base,
      angles: [
        ...base.angles,
        { id: 'hipHeight', kind: 'height', points: ['ankle', 'hip'] },
      ],
      counter: {
        signals: {
          side: [
            {
              measure: 'hipHeight',
              direction: 'decrease',
              scale: 'rest',
              minAmplitude: 0.12,
              rom: { start: 1, target: 0.5, minPct: 80 },
              start: {
                unit: 'leg',
                min: 0.7,
                reason: 'test: standing, hips a leg above the ankles',
              },
            },
          ],
        },
      },
    };
    const { traces, engine } = run(def, squatFrames({ reps: 3 }));
    expect(traces.length).toBeGreaterThanOrEqual(3);
    // Standing: the hips are almost a full leg above the ankles.
    for (const c of traces) {
      expect(c.startRatio).toBeGreaterThan(0.9);
      expect(c.startRatio).toBeLessThan(1.02);
      expect(c.startRefused).toBe(false);
    }
    expect(engine.summary().reps.total).toBe(3);
    const strict = structuredClone(def);
    strict.counter!.signals.side![0]!.start!.min = 1.1;
    expect(
      run(strict, squatFrames({ reps: 3 })).engine.summary().reps.total
    ).toBe(0);
  });

  it('drops a signal whose body unit the source cannot measure', () => {
    // Pretend Apple Vision had no elbows: push-up's arm unit is unknown.
    const set = SOURCE_JOINTS['apple-vision'] as Set<number>;
    const removed = [JOINT_INDEX.left_elbow!, JOINT_INDEX.right_elbow!];
    removed.forEach((i) => set.delete(i));
    try {
      const def = content('pushup');
      const declared = def.counter!.signals.side!.some((s) => s.start);
      const s = sourceSupport(def, 'apple-vision');
      if (declared) {
        expect(s.status).toBe('blocked');
        expect(s.droppedSignals.some((x) => x.includes('(start arm)'))).toBe(
          true
        );
      }
    } finally {
      removed.forEach((i) => set.add(i));
    }
    expect(sourceSupport(content('pushup'), 'apple-vision').status).not.toBe(
      'blocked'
    );
  });
});
