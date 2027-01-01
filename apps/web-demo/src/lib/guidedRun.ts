/**
 * One guided workout run (R13 MS-11, docs/DESIGN.md §6.8): the Workout
 * state machine of packages/session driven by a frame source, one Runner
 * (engine + set session) per set. No React and no DOM here, so the whole
 * flow is tested in Node with the replay source.
 */
import type { ExerciseDef, KneeSetReport, PoseFrame } from '@gfe/core';
import {
  didSomething,
  isGraded,
  precheck,
  setResult,
  summarizeWorkout,
  Workout,
  type CoachLine,
  type Effort,
  type FlowCue,
  type Locale,
  type PrecheckItem,
  type SessionState,
  type SetResult,
  type WorkoutEnd,
  type WorkoutPlan,
  type WorkoutState,
  type WorkoutSummary,
} from '@gfe/session';
import { SESSION_CONTENT } from './content';
import { LUMA_MIN } from './light';
import { Runner, type MuscleState } from './runner';
import { ReelRecorder, type Reel } from './share/reel';
import type { FrameSource } from './sources';
import { CameraTimeline, type CameraTick } from './cameraTimeline';

/** Start pose held this long ends the precheck (DESIGN §6.8 step 3). */
export const HOLD_START_MS = 1000;
/** After the target is reached, the set ends this much later. */
export const FINISH_DELAY_MS = 1200;
/** Nobody seen for this long at the end of a rest: the next set waits. */
export const ABSENT_MS = 3000;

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
  cameraStalled: boolean;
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
  private cameraTimeline: CameraTimeline | null = null;
  private items: PrecheckItem[] = [];
  private holdSince: number | null = null;
  private heldMs = 0;
  private finishAt: number | null = null;
  private spoken = 0;
  /** Pauses of this set: how long the hold's clock had run, and the time. */
  private pauses: Array<{ heldMs: number; before: number }> = [];
  /** Last time somebody was in the picture. */
  private seenAt = -Infinity;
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
    this.pauses = [];
    this.finishAt = null;
    this.recorder = new ReelRecorder(this.o.def.id, this.o.def.mode);
  }

  /** Applies flow cues: entering a countdown readies a set, "go" arms it. */
  private apply(cues: FlowCue[], t: number): void {
    for (const c of cues) {
      // The 3-2-1 after a pause goes on with the same set: nothing to ready.
      if (c.kind === 'countdown' && c.n === 3 && !this.workout.isPaused) {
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
    if (this.o.source.kind === 'camera')
      this.cameraTimeline = new CameraTimeline(now);
    this.o.source.idle(now);
    this.holdSince = null;
    this.apply(this.workout.next(now), now);
  }

  /** "Bỏ qua" on the current step. */
  skip(now: number): void {
    if (this.workout.isPaused) return;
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

  // ---- Pause, rest and ending (R21, ADR-0034) ----

  pause(now: number): void {
    this.workout.pause(now);
  }
  resume(now: number): void {
    this.apply(this.workout.resume(now), now);
  }
  /** "Nghỉ thêm", or "Chưa sẵn sàng" while 3-2-1 already runs. */
  extendRest(now: number): void {
    this.workout.extendRest(now);
  }
  rate(setIndex: number, effort: Effort | null): void {
    this.workout.rate(setIndex, effort);
  }

  /**
   * Ends the workout and keeps what was done, the set in progress included.
   * With nothing done there is nothing to keep: the run just stops, unless
   * the person reported discomfort.
   */
  endNow(now: number, end: WorkoutEnd): void {
    const w = this.workout;
    let current: SetResult | undefined;
    if (w.state().step === 'set' && this.runner) {
      const last = w.state().setIndex === w.plan.sets - 1;
      if (end === 'early' && last && this.finishAt !== null) {
        // The last target is reached: that is the end, not an early one.
        this.endSet(now, false);
        return;
      }
      const broken = this.brokenMs();
      const final = this.closeSet(now);
      const own = setResult(final, true, broken);
      if (didSomething(own) || own.unconfirmed > 0) current = own;
    }
    // Two reps on the screen that were never confirmed are not "nothing":
    // the summary says why they do not count.
    const s = this.sumUp(current);
    if (end !== 'discomfort' && !didSomething(s) && s.unconfirmed === 0) {
      this.stop(now);
      return;
    }
    this.runner = null;
    w.endNow(now, end, current);
  }

  /**
   * What has been done so far, the set in progress included: what a call or
   * a closed tab must not lose. Null while nothing is counted.
   */
  progress(): WorkoutSummary | null {
    const st = this.workout.state();
    if (st.summary) return didSomething(st.summary) ? st.summary : null;
    const cur = st.step === 'set' ? this.session : null;
    const own = cur && setResult(cur, true, this.brokenMs());
    // A set that has only just begun is not a set of nothing.
    const s = this.sumUp(own && didSomething(own) ? own : undefined);
    return didSomething(s) ? s : null;
  }

  /** The finished sets and `current`. */
  private sumUp(current?: SetResult): WorkoutSummary {
    const st = this.workout.state();
    return summarizeWorkout(
      current ? [...st.results, current] : st.results,
      this.o.def.mode === 'hold' ? 'hold' : 'rep',
      { end: 'early', graded: isGraded(this.o.def), efforts: st.efforts }
    );
  }

  /** The set's own clock: `now` without the time it was paused. */
  private local(now: number): number {
    return this.workout.setClock(now);
  }

  private closeSet(now: number): SessionState {
    const r = this.runner!;
    const final = r.session.finish(this.local(now));
    this.lastSet = final;
    this.lastKnee = r.knee();
    this.lastMuscles = r.muscles();
    if (this.recorder) this.reelList.push(this.recorder.finish());
    this.recorder = null;
    this.session = null;
    this.runner = null;
    this.finishAt = null;
    this.o.source.idle(now);
    return final;
  }

  private endSet(now: number, skipped: boolean): void {
    if (!this.runner) return;
    const broken = this.brokenMs();
    const final = this.closeSet(now);
    this.speak(final, now);
    const result = setResult(final, skipped, broken);
    this.apply(this.workout.finishSet(now, result), now);
  }

  /** Notes a pause that has begun, by a tap or because the page slept. */
  private notePause(): void {
    const w = this.workout;
    const before = w.pausedMs;
    if (!w.isPaused || w.state().step !== 'set') return;
    if (this.pauses.some((p) => p.before === before)) return;
    this.pauses.push({ heldMs: this.session?.hold?.heldMs ?? 0, before });
  }

  /**
   * Time of the pauses in the middle of the hold (R23): the clock had run
   * before and went on after. A hold in pieces is not one hold, whoever
   * stopped the clock.
   */
  private brokenMs(): number {
    const held = this.session?.hold?.heldMs ?? 0;
    const total = this.workout.pausedMs;
    return this.pauses.reduce((sum, p, i) => {
      const ms = (this.pauses[i + 1]?.before ?? total) - p.before;
      return p.heldMs > 0 && held > p.heldMs ? sum + ms : sum;
    }, 0);
  }

  /** Samples on the set's own clock (the camera stamps them with real time). */
  private poll(now: number): CameraTick[] {
    const out = this.cameraTimeline
      ? this.cameraTimeline.read(this.o.source.poll(now), now, false)
      : this.o.source.poll(this.local(now));
    const off = this.workout.pausedMs;
    if (off === 0 || this.o.source.kind !== 'camera') return out;
    return out.map((s) => ({
      ...s,
      t: s.t - off,
      frame: s.frame && { ...s.frame, t: s.t - off },
    }));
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
    this.apply(w.tick(now, { attended: now - this.seenAt < ABSENT_MS }), now);
    if (w.isPaused) {
      this.notePause();
      // Nothing is counted; the camera picture stays live to get back in place.
      if (this.cameraTimeline) {
        for (const s of this.cameraTimeline.read(
          this.o.source.poll(now),
          now,
          true
        ))
          this.frame = s.frame;
        if (this.cameraTimeline.stalled) this.frame = null;
      }
      return;
    }
    for (const s of this.poll(now)) {
      if (this.cameraTimeline) this.frame = s.frame;
      if (s.frame) {
        this.frame = s.frame;
        this.seenAt = now;
      }
      const step = w.state().step;
      const r = this.runner;
      if (!r || (step !== 'precheck' && step !== 'countdown' && step !== 'set'))
        continue;
      // A batch can contain pre-go timestamps when the first timeout
      // straddles countdown. Never arm the set's session in the past.
      if (
        this.cameraTimeline &&
        step === 'set' &&
        s.t < this.local(w.stepStart())
      )
        continue;
      const res = r.feed(s.frame, s.t, s.transportMissing);
      this.session = res.state;
      if (this.recorder && (step === 'set' || step === 'countdown')) {
        if (s.frame) this.recorder.push(s.frame, res.snapshot.hold.heldMs);
        for (const e of res.events)
          if (e.type === 'REP_DONE') this.recorder.rep(e.rep);
      }
      if (step === 'set') {
        this.speak(res.state, s.t);
        const st = res.state;
        const reached =
          // A count that cannot be relied on does not end the set (R23).
          (st.reps.target !== null &&
            st.reps.left === 0 &&
            !st.support.timerMode) ||
          res.events.some((e) => e.type === 'HOLD_TARGET');
        if (reached && this.finishAt === null)
          this.finishAt = s.t + FINISH_DELAY_MS;
      }
      if (step === 'precheck') {
        this.items = precheck(
          {
            def: r.def,
            landmarks: s.frame?.lm ?? null,
            luma: s.transportMissing ? null : this.o.source.luma(),
            lumaMin: LUMA_MIN,
            snapshot: res.snapshot,
            parts: SESSION_CONTENT.coverage.parts,
          },
          SESSION_CONTENT.precheck,
          this.o.locale
        );
        const ready =
          s.frame !== null &&
          res.snapshot.posture === 'ok' &&
          res.snapshot.viewMismatch === null;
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
      const local = this.local(now);
      if (this.finishAt === null && this.o.source.ended(local))
        this.finishAt = local;
      if (this.finishAt !== null && local >= this.finishAt)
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
      frame: this.cameraTimeline?.stalled ? null : this.frame,
      cameraStalled: this.cameraTimeline?.stalled ?? false,
      precheck: this.items,
      heldMs: this.heldMs,
    };
  }
}
