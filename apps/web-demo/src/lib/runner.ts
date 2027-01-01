/**
 * Engine + session for one set: what every mode of the page feeds frames
 * into. The engine is the real TS core (packages/core) adapted to the pose
 * source exactly as eval and the app do (sourceSupport); the session is
 * packages/session (ADR-0012).
 */
import {
  ExerciseEngine,
  KneeRecorder,
  LoadMeter,
  MuscleTracker,
  sourceSupport,
  type EngineEvent,
  type EngineSnapshot,
  type ExerciseDef,
  type KneeSetReport,
  type MuscleWeight,
  type PostureLoad,
  type PoseFrame,
  type PoseSource,
} from '@gfe/core';
import { SetSession, type Locale, type SessionState } from '@gfe/session';
import { CUES, SESSION_CONTENT } from './content';
import { EXERCISE_MUSCLES } from './muscles';

export type RunnerOptions = {
  def: ExerciseDef;
  locale: Locale;
  source?: PoseSource;
  armed?: boolean;
  targetReps?: number | null;
  targetHoldMs?: number | null;
  heightCm?: number | null;
};

/** The muscle model at a frame (R20 MV-2): it reads the engine only. */
export type MuscleState = {
  /** How hard the movement works now, 0..1. */
  drive: number;
  /** Drive × time of the set, seconds. */
  workSec: number;
  weights: readonly MuscleWeight[];
  /** Load from the posture (MV-3); null whenever it is not sure. */
  load: PostureLoad | null;
};

export type Step = {
  state: SessionState;
  snapshot: EngineSnapshot;
  events: EngineEvent[];
};

export class Runner {
  readonly engine: ExerciseEngine;
  readonly session: SetSession;
  readonly def: ExerciseDef;
  /** Frames and counted reps of exercises with a knee report (ADR-0025). */
  private readonly kneeRec: KneeRecorder | null;
  private readonly muscleTracker: MuscleTracker | null;
  private readonly loadMeter: LoadMeter;

  constructor(o: RunnerOptions) {
    const source = o.source ?? 'mediapipe';
    const support = sourceSupport(o.def, source);
    this.def = o.def;
    const targetHoldMs =
      o.targetHoldMs ??
      (o.def.mode === 'hold' ? (o.def.defaults.holdSec ?? 30) * 1000 : null);
    this.engine = new ExerciseEngine(support.def ?? o.def, {
      source,
      armed: o.armed ?? true,
      ...(targetHoldMs !== null ? { targetHoldMs } : {}),
    });
    const muscles = EXERCISE_MUSCLES[o.def.id];
    this.muscleTracker = muscles
      ? new MuscleTracker(support.def ?? o.def, muscles)
      : null;
    this.loadMeter = new LoadMeter(o.def.id);
    this.kneeRec = o.def.kneeReport ? new KneeRecorder(o.def.kneeReport) : null;
    this.session = new SetSession({
      def: o.def,
      content: SESSION_CONTENT,
      cues: CUES,
      locale: o.locale,
      ...(o.targetReps !== undefined ? { targetReps: o.targetReps } : {}),
      targetHoldMs,
      heightCm: o.heightCm ?? null,
    });
  }

  /** One detection; `frame` null = no person at `t`. */
  feed(frame: PoseFrame | null, t: number, transportMissing = false): Step {
    const events = frame
      ? this.engine.process(frame)
      : this.engine.process(null, t, transportMissing);
    const snapshot = this.engine.snapshot();
    if (this.kneeRec) {
      if (frame) this.kneeRec.frame(frame);
      for (const e of events)
        if (e.type === 'REP_DONE') this.kneeRec.rep(e.rep, snapshot.view);
    }
    const aspect = frame ? frame.width / frame.height : undefined;
    this.muscleTracker?.update(snapshot, {
      events,
      landmarks: frame?.lm ?? null,
      aspect,
    });
    this.loadMeter.update(snapshot, frame?.lm ?? null, aspect ?? 1);
    const state = this.session.update({
      t: frame?.t ?? t,
      transportMissing,
      events,
      snapshot,
      landmarks: frame?.lm ?? null,
      aspect,
    });
    return { state, snapshot, events };
  }

  /**
   * Per-rep knee values of the set so far (ADR-0025), for exercises with a
   * knee report; null otherwise or before the camera view is known.
   */
  knee(): KneeSetReport | null {
    return this.kneeRec?.report(this.engine.snapshot().view) ?? null;
  }

  /** Muscle model of the set so far; null for an exercise not in the table. */
  muscles(): MuscleState | null {
    const m = this.muscleTracker;
    return (
      m && {
        drive: m.drive,
        workSec: m.workSec,
        weights: m.weights,
        load: this.loadMeter.shown,
      }
    );
  }

  arm(t: number): void {
    this.engine.arm(t);
  }
}
