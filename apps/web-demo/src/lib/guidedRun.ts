/**
 * One guided workout run (R13 MS-11, docs/DESIGN.md §6.8): the Workout
 * state machine of packages/session driven by a frame source, one Runner
 * (engine + set session) per set. No React and no DOM here, so the whole
 * flow is tested in Node with the replay source.
 */
import type { ExerciseDef, KneeSetReport, PoseFrame } from '@gfe/core';
import {
  precheck,
  setResult,
  Workout,
  type CoachLine,
  type FlowCue,
  type Locale,
  type PrecheckItem,
  type SessionState,
  type WorkoutPlan,
  type WorkoutState,
} from '@gfe/session';
import { SESSION_CONTENT } from './content';
import { LUMA_MIN } from './light';
import { Runner, type MuscleState } from './runner';
import { ReelRecorder, type Reel } from './share/reel';
import type { FrameSource } from './sources';

/** Start pose held this long ends the precheck (DESIGN §6.8 step 3). */
export const HOLD_START_MS = 1000;
/** After the target is reached, the set ends this much later. */
export const FINISH_DELAY_MS = 1200;

export type GuidedEvent =
  | { t: number; kind: 'flow'; cue: FlowCue }
  | { t: number; kind: 'line'; line: CoachLine };

export type GuidedSnapshot = {
  workout: WorkoutState;
  /** The current set's session (null between sets). */
  session: SessionState | null;
  /** The last finished set (for the rest screen). */
  lastSet: SessionState | null;
  /** Per-rep knee values of the last finished set (ADR-0025), or null. */
  lastKnee: KneeSetReport | null;
  /** Muscle model of the current set, and of the last finished one. */
  muscles: MuscleState | null;
  lastMuscles: MuscleState | null;
  frame: PoseFrame | null;
  precheck: PrecheckItem[];
  /** Start pose held so far, ms (precheck). */
  heldMs: number;
};

export type GuidedOptions = {
  def: ExerciseDef;
  plan?: Partial<WorkoutPlan>;
  locale: Locale;
  source: FrameSource;
  heightCm?: number | null;
  onEvent?: (e: GuidedEvent) => void;
};

export class GuidedRun {
  readonly workout: Workout;
  readonly events: GuidedEvent[] = [];
  private runner: Runner | null = null;
  private session: SessionState | null = null;
  private lastSet: SessionState | null = null;
  private lastKnee: KneeSetReport | null = null;
  private lastMuscles: MuscleState | null = null;
  private frame: PoseFrame | null = null;
  private items: PrecheckItem[] = [];
  private holdSince: number | null = null;
  private heldMs = 0;
  private finishAt: number | null = null;
  private spoken = 0;
  /** Joint numbers of the current set, for the result card and clip. */
  private recorder: ReelRecorder | null = null;
  private readonly reelList: Reel[] = [];

  constructor(private readonly o: GuidedOptions) {
    this.workout = new Workout(o.def, o.plan);
  }

  private emit(e: GuidedEvent) {
    this.events.push(e);
    this.o.onEvent?.(e);
  }

  private newRunner(): void {
    const p = this.workout.plan;
    this.runner = new Runner({
      def: this.o.def,
      locale: this.o.locale,
      source: 'mediapipe',
      armed: false,
      targetReps: p.reps,
      targetHoldMs: p.holdSec !== null ? p.holdSec * 1000 : null,
      heightCm: this.o.heightCm ?? null,
    });
    this.session = null;
    this.spoken = 0;
    this.finishAt = null;
    this.recorder = new ReelRecorder(this.o.def.id, this.o.def.mode);
  }

  /** Applies flow cues: entering a countdown readies a set, "go" arms it. */
  private apply(cues: FlowCue[], t: number): void {
    for (const c of cues) {
      if (c.kind === 'countdown' && c.n === 3) {
        if (!this.runner) this.newRunner();
        this.o.source.idle(t);
      }
      if (c.kind === 'go') {
        const goT = this.workout.stepStart();
        this.runner?.arm(goT);
        this.o.source.startSet(goT);
      }
      this.emit({ t, kind: 'flow', cue: c });
    }
  }

  /** setup → precheck (the person's tap: camera on, sound on). */
  begin(now: number): void {
    if (this.workout.state().step !== 'setup') return;
    this.newRunner();
    this.o.source.idle(now);
    this.holdSince = null;
    this.apply(this.workout.next(now), now);
  }

  /** "Bỏ qua" on the current step. */
  skip(now: number): void {
    const step = this.workout.state().step;
    if (step === 'set') {
      this.endSet(now, true);
      return;
    }
    if (step === 'setup') {
      this.begin(now);
      return;
    }
    this.apply(this.workout.skip(now), now);
  }

  /** "Xong hiệp". */
  finishSet(now: number): void {
    if (this.workout.state().step === 'set') this.endSet(now, false);
  }

  stop(now: number): void {
    this.workout.stop(now);
    this.runner = null;
  }

  private endSet(now: number, skipped: boolean): void {
    const r = this.runner;
    if (!r) return;
    const final = r.session.finish(now);
    this.speak(final, now);
    this.lastSet = final;
    this.lastKnee = r.knee();
    this.lastMuscles = r.muscles();
    if (this.recorder) this.reelList.push(this.recorder.finish());
    this.recorder = null;
    this.session = null;
    this.runner = null;
    this.finishAt = null;
    this.o.source.idle(now);
    this.apply(this.workout.finishSet(now, setResult(final, skipped)), now);
  }

  private speak(s: SessionState, t: number): void {
    for (let i = this.spoken; i < s.transcript.length; i++)
      this.emit({
        t: s.transcript[i]!.t ?? t,
        kind: 'line',
        line: s.transcript[i]!,
      });
    this.spoken = s.transcript.length;
  }

  tick(now: number): void {
    const w = this.workout;
    if (w.state().step === 'stopped') return;
    this.apply(w.tick(now), now);
    for (const s of this.o.source.poll(now)) {
      if (s.frame) this.frame = s.frame;
      const step = w.state().step;
      const r = this.runner;
      if (!r || (step !== 'precheck' && step !== 'countdown' && step !== 'set'))
        continue;
      const res = r.feed(s.frame, s.t);
      this.session = res.state;
      if (this.recorder && (step === 'set' || step === 'countdown')) {
        if (s.frame) this.recorder.push(s.frame);
        for (const e of res.events) {
          if (e.type === 'REP_DONE') this.recorder.rep(e.rep);
          if (e.type === 'HOLD_START') this.recorder.holdStart(e.t);
        }
      }
      if (step === 'set') {
        this.speak(res.state, s.t);
        const st = res.state;
        const reached =
          (st.reps.target !== null && st.reps.left === 0) ||
          res.events.some((e) => e.type === 'HOLD_TARGET');
        if (reached && this.finishAt === null)
          this.finishAt = s.t + FINISH_DELAY_MS;
      }
      if (step === 'precheck') {
        this.items = precheck(
          {
            def: r.def,
            landmarks: s.frame?.lm ?? null,
            luma: this.o.source.luma(),
            lumaMin: LUMA_MIN,
            snapshot: res.snapshot,
          },
          SESSION_CONTENT.precheck,
          this.o.locale
        );
        const ready =
          res.snapshot.posture === 'ok' && res.snapshot.viewMismatch === null;
        if (ready) {
          this.holdSince ??= s.t;
          this.heldMs = s.t - this.holdSince;
          if (this.heldMs >= HOLD_START_MS) {
            this.holdSince = null;
            this.heldMs = 0;
            this.apply(w.next(s.t), s.t);
          }
        } else {
          this.holdSince = null;
          this.heldMs = 0;
        }
      }
    }
    if (w.state().step === 'set') {
      if (this.finishAt === null && this.o.source.ended(now))
        this.finishAt = now;
      if (this.finishAt !== null && now >= this.finishAt)
        this.endSet(now, false);
    }
  }

  /** Joint numbers of each finished set (result card and clip, MS-16). */
  reels(): readonly Reel[] {
    return this.reelList;
  }

  snapshot(): GuidedSnapshot {
    return {
      workout: this.workout.state(),
      session: this.session,
      lastSet: this.lastSet,
      lastKnee: this.lastKnee,
      muscles: this.runner?.muscles() ?? null,
      lastMuscles: this.lastMuscles,
      frame: this.frame,
      precheck: this.items,
      heldMs: this.heldMs,
    };
  }
}
