/**
 * Camera demo session: feeds PoseFrames to the TS core ExerciseEngine and turns
 * its events into what the screen shows. Pure TypeScript (testable on Node).
 *
 * Message priority (docs/COACH_BRAIN.md, safety first): a `danger` form cue
 * always wins and is never replaced by a lower-priority message while shown;
 * then "back in frame"/"back in position"/"move the phone" (wrong camera
 * view); then `warn`, then `info` cues.
 */
import {
  ExerciseEngine,
  type CameraView,
  type EngineEvent,
  type EngineSnapshot,
  type ExerciseDef,
  type PoseFrame,
  type SetSummary,
  type Severity,
} from '@gfe/core';
import type { MessageKey } from '../i18n';
import type { CueText } from '../content/exercises';

export type Locale = 'vi' | 'en';

/** Text from content (cue) or an i18n key (status). */
export type DemoMessage =
  | { kind: 'cue'; text: string; severity: Severity; until: number }
  | { kind: 'status'; key: MessageKey; priority: number; until: number };

export type DemoState = {
  snapshot: EngineSnapshot;
  message: DemoMessage | null;
  /** Events produced by the last frame (for logging/tests). */
  events: EngineEvent[];
  /**
   * R11 (ADR-0011, temporary): the provisional count while the engine holds
   * cycles that have not opened a set yet (REP_PENDING), null otherwise.
   */
  pending: number | null;
};

export const CUE_SHOW_MS = 3000;

const PRIORITY: Record<Severity, number> = { danger: 3, warn: 1, info: 0 };
const STATUS_PRIORITY = 2;

const VIEW_KEYS: Record<CameraView, MessageKey> = {
  side: 'camera.viewSide',
  front: 'camera.viewFront',
};
const isViewKey = (k: MessageKey) =>
  k === VIEW_KEYS.side || k === VIEW_KEYS.front;

function priorityOf(m: DemoMessage): number {
  return m.kind === 'cue' ? PRIORITY[m.severity] : m.priority;
}

export type FaultCount = {
  ruleId: string;
  severity: Severity;
  count: number;
  cue: string;
};

export class DemoSession {
  readonly engine: ExerciseEngine;
  private message: DemoMessage | null = null;
  private pending: number | null = null;

  constructor(
    readonly def: ExerciseDef,
    private readonly cues: Readonly<Record<string, CueText>>,
    private locale: Locale = 'vi',
    options: ConstructorParameters<typeof ExerciseEngine>[1] = {}
  ) {
    this.engine = new ExerciseEngine(def, options);
  }

  setLocale(locale: Locale): void {
    this.locale = locale;
  }

  cueText(concept: string): string {
    const cue = this.cues[concept];
    return cue ? cue[this.locale] : concept;
  }

  /** Process one detection (null = no person found at time `t`). */
  handle(frame: PoseFrame | null, t: number): DemoState {
    const events = frame
      ? this.engine.process(frame)
      : this.engine.process(null, t);
    const now = frame ? frame.t : t;
    for (const e of events) this.apply(e, now);
    if (this.message && now >= this.message.until) this.message = null;
    return {
      snapshot: this.engine.snapshot(),
      message: this.message,
      events,
      pending: this.pending,
    };
  }

  private offer(next: DemoMessage, now: number): void {
    const current = this.message;
    if (
      current &&
      now < current.until &&
      priorityOf(current) > priorityOf(next)
    ) {
      return;
    }
    this.message = next;
  }

  private apply(e: EngineEvent, now: number): void {
    switch (e.type) {
      case 'REP_PENDING':
        this.pending = e.shown;
        return;
      case 'REP_CANCELLED':
      case 'REP_DONE':
        this.pending = null;
        return;
      case 'FORM_FAULT':
        if (!e.announce) return;
        this.offer(
          {
            kind: 'cue',
            text: this.cueText(e.cueConcept),
            severity: e.severity,
            until: now + CUE_SHOW_MS,
          },
          now
        );
        return;
      case 'POSE_LOST':
        this.offer(
          {
            kind: 'status',
            key: 'camera.backInFrame',
            priority: STATUS_PRIORITY,
            until: Number.POSITIVE_INFINITY,
          },
          now
        );
        return;
      case 'POSTURE_LOST':
        this.offer(
          {
            kind: 'status',
            key: 'camera.backInPosition',
            priority: STATUS_PRIORITY,
            until: Number.POSITIVE_INFINITY,
          },
          now
        );
        return;
      case 'VIEW_MISMATCH':
        // Ask for the view the exercise needs (not the one detected).
        this.offer(
          {
            kind: 'status',
            key: VIEW_KEYS[e.expected],
            priority: STATUS_PRIORITY,
            until: Number.POSITIVE_INFINITY,
          },
          now
        );
        return;
      case 'VIEW_OK':
        if (this.message?.kind === 'status' && isViewKey(this.message.key)) {
          this.message = null;
        }
        return;
      case 'POSE_FOUND':
      case 'POSTURE_OK':
        // A wrong camera view stays on screen until VIEW_OK.
        if (
          this.message?.kind === 'status' &&
          !(isViewKey(this.message.key) && this.engine.snapshot().viewMismatch)
        ) {
          this.message = null;
        }
        return;
      default:
        return;
    }
  }

  summary(): SetSummary {
    return this.engine.summary();
  }

  /** Fault counts with the cue text the user saw, most frequent first. */
  faultList(): FaultCount[] {
    return this.engine
      .summary()
      .faults.map((f) => {
        const rule = this.def.formRules.find((r) => r.id === f.ruleId);
        return {
          ...f,
          cue: rule ? this.cueText(rule.cueConcept) : f.ruleId,
        };
      })
      .sort(
        (a, b) =>
          PRIORITY[b.severity] - PRIORITY[a.severity] || b.count - a.count
      );
  }

  reset(): void {
    this.engine.reset();
    this.message = null;
    this.pending = null;
  }
}
