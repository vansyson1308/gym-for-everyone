/**
 * Engine + session for one set: what every mode of the page feeds frames
 * into. The engine is the real TS core (packages/core) adapted to the pose
 * source exactly as eval and the app do (sourceSupport); the session is
 * packages/session (ADR-0012).
 */
import {
  ExerciseEngine,
  KneeRecorder,
  sourceSupport,
  type EngineEvent,
  type EngineSnapshot,
  type ExerciseDef,
  type KneeSetReport,
  type PoseFrame,
  type PoseSource,
} from '@gfe/core';
import { SetSession, type Locale, type SessionState } from '@gfe/session';
import { CUES, SESSION_CONTENT } from './content';

export type RunnerOptions = {
  def: ExerciseDef;
  locale: Locale;
  source?: PoseSource;
  armed?: boolean;
  targetReps?: number | null;
  targetHoldMs?: number | null;
  heightCm?: number | null;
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
  feed(frame: PoseFrame | null, t: number): Step {
    const events = frame
      ? this.engine.process(frame)
      : this.engine.process(null, t);
    const snapshot = this.engine.snapshot();
    if (this.kneeRec) {
      if (frame) this.kneeRec.frame(frame);
      for (const e of events)
        if (e.type === 'REP_DONE') this.kneeRec.rep(e.rep, snapshot.view);
    }
    const state = this.session.update({
      t: frame?.t ?? t,
      events,
      snapshot,
      landmarks: frame?.lm ?? null,
      aspect: frame ? frame.width / frame.height : undefined,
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

  arm(t: number): void {
    this.engine.arm(t);
  }
}
