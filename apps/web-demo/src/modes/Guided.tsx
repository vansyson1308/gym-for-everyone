/**
 * "Tập có hướng dẫn" (R13 MS-11, docs/DESIGN.md §6.8): choose an exercise
 * and plan → place the phone → precheck → 3-2-1 → set → rest → … → summary.
 *
 * Frame source: the camera, or with `src=replay:<set>` the fake camera
 * that replays a preview set's joint data (tests, showcase). `drive=1`
 * hands the clock to a script (`window.__gfeSeek(ms)`), as in "Xem thử".
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  clockText,
  commentScope,
  fillSlots,
  goodFormOfAll,
  normalizePlan,
  PLAN_LIMITS,
  afterPain,
  painStands,
  startPlanFor,
  blindText,
  stoppedText,
  suggestionFor,
  withTime,
  workoutId,
  type WorkoutEnd,
  type WorkoutPlan,
  type WorkoutSummary,
} from '@gfe/session';
import { CameraError, CameraSource } from '../lib/cameraSource';
import {
  EXERCISES,
  EXERCISE_IDS,
  isBetaExercise,
  REFERENCES,
  SESSION_CONTENT,
  START_SAFETY,
  type ExerciseId,
} from '../lib/content';
import { GuidedRun, type GuidedSnapshot } from '../lib/guidedRun';
import { heldSeconds, seconds, useI18n } from '../lib/i18n';
import { POSE_ASPECT, poseBox, startPose } from '../lib/poses';
import { KneeReport } from '../components/KneeReport';
import { loadFrames } from '../lib/preview';
import { ReplaySource, type FrameSource } from '../lib/sources';
import { useVoice, voice } from '../lib/voice';
import { keepAwake } from '../lib/wakeLock';
import { AvatarCanvas } from '../components/AvatarCanvas';
import {
  AdviceCard,
  AfterWorkout,
  CorrectionCard,
  Coverage,
  DiscomfortCard,
  PauseSheet,
  RestSheet,
  ScopeList,
} from '../components/FlowSheets';
import { DraftCard, HistoryShort } from '../components/HistoryPanel';
import { PrecheckList } from '../components/PrecheckList';
import { Sheet } from '../components/Sheet';
import { Tempo } from '../components/Tempo';
import { SetupGuide } from '../components/SetupGuide';
import { MuscleInfo, SetMuscles } from '../components/Muscles';
import { StartSafety } from '../components/StartSafety';
import { StatusIcon } from '../components/StatusIcon';
import { Stepper } from '../components/Stepper';
import {
  countedOf,
  mainCorrectionText,
  WorkoutScreen,
  type ProcessorInfo,
} from '../components/WorkoutScreen';
import { SharePanel } from '../components/SharePanel';
import { InstallPrompt } from '../components/InstallPrompt';
import {
  challengeUrl,
  challengeWhat,
  DEMO_URL,
  parseChallenge,
} from '../lib/share/link';
import { heldOf, type Reel, type ShareInput } from '../lib/share/reel';
import { writeDraft } from '../lib/draft';
import { localData, useRecent } from '../lib/localData';
import { settle } from '../lib/touch';
import { Manual } from './Manual';

export type GuidedParams = {
  exercise?: string;
  /** `camera` (default) or `replay:<preview set id>`. */
  src?: string;
  sets?: number;
  reps?: number;
  hold?: number;
  rest?: number;
  drive?: boolean;
  /** Skip the choose screen (go straight to the setup guide). */
  go?: boolean;
  /** Challenge code (`squat-20x1`, MS-17 b): printed on the result card. */
  c?: string;
  /** One tap from home (MS-17 a): start at once, no setup screen tap. */
  quick?: boolean;
  /** `manual`: the workout without a camera, logged by hand (R21). */
  mode?: string;
};

declare global {
  interface Window {
    /**
     * performance.now() when the count first showed a number above 0
     * (ADR-0020: the first rep, confirmed or still held). Tests time it.
     */
    __gfeFirstCount?: number;
    /** performance.now() of "go": the set (and a replayed clip) starts. */
    __gfeGo?: number;
  }
}

declare global {
  interface Window {
    /** Guided run events (flow cues and coach lines) for the showcase mix. */
    __gfeGuided?: { events: GuidedRun['events']; t0: number };
    /** Detection counters for the privacy test (tests/privacy.spec.ts). */
    __gfeCameraStats?: {
      detections: number;
      withPerson: number;
      delegate: string;
    };
  }
}

/** The reel with the most reps or the longest hold (the last one on a tie). */
export function pickReel(reels: readonly Reel[]): Reel | null {
  const size = (r: Reel) => (r.mode === 'hold' ? heldOf(r) : r.reps.length);
  let best: Reel | null = null;
  for (const r of reels)
    if (r.frames.length && (!best || size(r) >= size(best))) best = r;
  return best;
}

/** Why the clock of a hold stood still while the person was there (R23). */
function StoppedNote({
  sets,
  exercise,
}: {
  sets: Parameters<typeof stoppedText>[0];
  exercise: string;
}) {
  const { locale } = useI18n();
  const text = stoppedText(sets, exercise, SESSION_CONTENT.coverage, locale);
  return text ? <p data-testid="hold-stopped">{text}</p> : null;
}

/** For how long the count could not be relied on, and why (R23). */
function BlindNote({ sets }: { sets: Parameters<typeof blindText>[0] }) {
  const { locale } = useI18n();
  const text = blindText(sets, SESSION_CONTENT.coverage, locale);
  return text ? <p data-testid="count-blind">{text}</p> : null;
}

function SummaryShare({
  reels,
  summary,
  name,
  mode,
  challenge,
}: {
  reels: readonly Reel[];
  summary: WorkoutSummary;
  name: string;
  mode: 'rep' | 'hold';
  challenge: { text: string; url: string } | null;
}) {
  const input = useMemo<ShareInput | null>(() => {
    const reel = pickReel(reels);
    // A card that says "0 lần" is nothing to show anyone.
    if (!reel || (summary.counted === 0 && (summary.heldMs ?? 0) < 1000))
      return null;
    return {
      reel,
      stats: {
        exercise: reel.exercise,
        name,
        counted: summary.counted,
        goodForm: mode === 'rep' ? goodFormOfAll(summary) : null,
        heldSec:
          mode === 'hold' ? Math.floor((summary.heldMs ?? 0) / 1000) : null,
        tempo: summary.avgTempo
          ? { downMs: summary.avgTempo.downMs, upMs: summary.avgTempo.upMs }
          : null,
        sets: summary.sets.length,
        link: challenge?.url ?? DEMO_URL,
        challenge: challenge?.text ?? null,
      },
    };
  }, [reels, summary, name, mode, challenge]);
  return input ? <SharePanel input={input} /> : null;
}

const startPlan = (id: ExerciseId): WorkoutPlan =>
  startPlanFor(EXERCISES[id]!, localData.recent(), Date.now());
/** A plan asked for by a link, or still there from the workout before. */
const lessAfterPain = (id: ExerciseId, p: WorkoutPlan): WorkoutPlan =>
  afterPain(
    EXERCISES[id]!,
    normalizePlan(EXERCISES[id]!, p),
    localData.recent(),
    Date.now()
  );

/** The tap was on the page before (or on a link): no other one is needed. */
const startsAlone = (p: GuidedParams) =>
  p.quick === true || (p.go === true && p.mode === 'manual');
/** Kept with the entry in the tab's own "back" list: it outlives a reload. */
const startedBefore = () =>
  (window.history.state as { started?: boolean } | null)?.started === true;
const noteStarted = () => window.history.replaceState({ started: true }, '');

const samePlan = (a: WorkoutPlan, b: WorkoutPlan) =>
  a.sets === b.sets &&
  a.reps === b.reps &&
  a.holdSec === b.holdSec &&
  a.restSec === b.restSec;

export function Guided({ params }: { params: GuidedParams }) {
  const { t, locale } = useI18n();
  const voiceState = useVoice();
  const initial: ExerciseId = (EXERCISE_IDS as readonly string[]).includes(
    params.exercise ?? ''
  )
    ? (params.exercise as ExerciseId)
    : 'squat';
  const [exercise, setExercise] = useState<ExerciseId>(initial);
  const def = EXERCISES[exercise]!;
  const [plan, setPlan] = useState<WorkoutPlan>(() =>
    lessAfterPain(initial, {
      ...startPlan(initial),
      ...(params.sets !== undefined ? { sets: params.sets } : {}),
      ...(params.reps !== undefined ? { reps: params.reps } : {}),
      ...(params.hold !== undefined ? { holdSec: params.hold } : {}),
      ...(params.rest !== undefined ? { restSec: params.rest } : {}),
    })
  );
  /** Goes on without a tap here, for once. */
  const [alone] = useState(() => startsAlone(params) && !startedBefore());
  const [screen, setScreen] = useState<
    'choose' | 'setup' | 'starting' | 'run' | 'denied' | 'error' | 'manual'
  >(() => {
    if (!params.go && !params.quick) return 'choose';
    // A reload (or Back) is nobody's tap: here nothing starts by itself.
    if (startsAlone(params) && !alone) return 'choose';
    return params.mode === 'manual' ? 'manual' : 'setup';
  });
  /** A new hand-logged workout each time it starts. */
  const [manualRun, setManualRun] = useState(0);
  const workouts = useRecent();
  // Pain heard of while a plan is already on the screen (another tab, a
  // workout left for this page) goes for that plan, too.
  const pain = workouts
    .filter((w) => w.end === 'discomfort')
    .map((w) => w.id)
    .join();
  useEffect(() => {
    if (pain) setPlan((p) => lessAfterPain(exercise, p));
  }, [pain, exercise]);
  const [snap, setSnap] = useState<GuidedSnapshot | null>(null);
  const [processor, setProcessor] = useState<ProcessorInfo | null>(null);
  const [showVideo, setShowVideo] = useState(true);
  const [failure, setFailure] = useState<{
    reason: CameraError['reason'];
    text: string;
  }>({ reason: 'unavailable', text: '' });
  const challenge = useMemo(() => {
    const c = parseChallenge(params.c, EXERCISES);
    if (!c || c.exercise !== exercise) return null;
    const d = EXERCISES[c.exercise]!;
    return {
      text: fillSlots(t('challenge.title'), {
        what: challengeWhat(c, d.name[locale], d.mode, locale),
      }),
      url: challengeUrl(c),
    };
  }, [params.c, exercise, t, locale]);

  const replayId = params.src?.startsWith('replay:')
    ? params.src.slice('replay:'.length)
    : null;
  /**
   * Sample data in real time is somebody else's workout: it is never kept,
   * shared or used for a suggestion. (`drive=1`, a script's clock, stands in
   * for the camera in the tests.)
   */
  const sample = replayId !== null && !params.drive;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const runRef = useRef<GuidedRun | null>(null);
  const sourceRef = useRef<FrameSource | null>(null);
  /** The start in progress: leaving meanwhile turns the camera off. */
  const startingRef = useRef<AbortController | null>(null);
  const clockRef = useRef<() => number>(() => performance.now());
  // The script clock (`drive=1`). Published on `window` only after the run
  // screen has been committed (effect below), so a script that sees
  // `__gfeSeek` also sees the run's first step in the DOM (R14-web: the
  // WebKit flake of QC-R13 was a test reading `starting` here).
  const seekRef = useRef<((ms: number) => Promise<number>) | null>(null);
  /** Start time and exercise of the workout on screen (its record's id). */
  const idRef = useRef('');

  const pick = (id: ExerciseId) => {
    setExercise(id);
    setPlan(startPlan(id));
  };

  const teardown = useCallback(() => {
    startingRef.current?.abort();
    startingRef.current = null;
    sourceRef.current?.close();
    sourceRef.current = null;
    runRef.current = null;
    seekRef.current = null;
    keepAwake(false);
    delete window.__gfeSeek;
  }, []);

  /** Back to the choice of exercise, with a plan that knows of any pain. */
  const toChoose = useCallback(() => {
    setPlan((p) => lessAfterPain(exercise, p));
    setScreen('choose');
  }, [exercise]);
  const exit = useCallback(() => {
    runRef.current?.stop(clockRef.current());
    teardown();
    voice.stopAll();
    setSnap(null);
    toChoose();
  }, [teardown, toChoose]);

  /** Ends the workout but keeps what was done; with nothing done, leaves. */
  const endNow = useCallback(
    (end: WorkoutEnd) => {
      const run = runRef.current;
      if (!run) return exit();
      voice.stopAll();
      run.endNow(clockRef.current(), end);
      const s = run.snapshot();
      if (s.workout.step === 'stopped') return exit();
      setSnap(s);
    },
    [exit]
  );

  const refresh = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    const s = run.snapshot();
    setSnap(s);
  }, []);

  // Start: the person's tap. Sound unlocks here; the camera opens here.
  const start = useCallback(async () => {
    startingRef.current?.abort();
    const starting = new AbortController();
    startingRef.current = starting;
    const unlocked = voice.unlock();
    delete window.__gfeFirstCount;
    delete window.__gfeGo;
    setScreen('starting');
    let source: FrameSource;
    try {
      if (replayId) {
        source = new ReplaySource(await loadFrames(replayId));
        setProcessor({
          delegate: null,
          reason: 'replay',
          gpuMs: null,
          cpuMs: null,
        });
      } else {
        const v = videoRef.current;
        if (!v) throw new CameraError('unavailable', 'no video element');
        const cam = await CameraSource.open(v, starting.signal);
        source = cam;
        setProcessor({
          delegate: cam.auto.detector.delegate,
          reason: cam.auto.choice.reason,
          gpuMs: cam.auto.bench.gpuMs,
          cpuMs: cam.auto.bench.cpuMs,
        });
        window.__gfeCameraStats = {
          detections: 0,
          withPerson: 0,
          delegate: cam.auto.detector.delegate,
        };
      }
    } catch (e) {
      if (starting.signal.aborted) return;
      if (e instanceof CameraError && e.reason === 'denied')
        setScreen('denied');
      else {
        setFailure({
          reason: e instanceof CameraError ? e.reason : 'unavailable',
          text: String(e instanceof Error ? e.message : e),
        });
        setScreen('error');
      }
      return;
    }
    if (starting.signal.aborted) {
      source.close();
      return;
    }
    startingRef.current = null;
    sourceRef.current = source;
    const run = new GuidedRun({
      def,
      plan,
      locale,
      source,
      onEvent: (e) => {
        if (params.drive) return;
        if (e.kind === 'flow') {
          // The set starts at the step's own start time (the replayed clip
          // plays from there), a little before this handler runs.
          if (e.cue.kind === 'go' && window.__gfeGo === undefined)
            window.__gfeGo = runRef.current?.workout.stepStart() ?? e.t;
          voice.flow(e.cue, e.t);
        } else voice.line(e.line);
      },
    });
    runRef.current = run;
    idRef.current = workoutId(Date.now(), def.id);
    if (!sample) localData.begin(idRef.current);
    keepAwake(true);
    setScreen('run');

    if (params.drive) {
      // Script clock: ms since the start tap.
      let now = 0;
      clockRef.current = () => now;
      window.__gfeGuided = { events: run.events, t0: 0 };
      run.begin(0);
      refresh();
      seekRef.current = async (ms: number) => {
        while (now + 33 <= ms) {
          now += 33;
          run.tick(now);
        }
        now = Math.max(now, ms);
        run.tick(now);
        refresh();
        await new Promise<void>((res) =>
          requestAnimationFrame(() => requestAnimationFrame(() => res()))
        );
        return now;
      };
      return;
    }
    clockRef.current = () => performance.now();
    run.begin(performance.now());
    // R17 (golden rule 6): the coach says the pre-start safety line once
    // the voice is ready, before the set; the screen shows it as text.
    const safety = START_SAFETY[def.id]?.vi;
    if (safety)
      void unlocked.then(() => {
        if (runRef.current === run)
          voice.startSafety(def.id, safety, performance.now());
      });
    const loop = () => {
      if (runRef.current !== run) return;
      run.tick(performance.now());
      const stats = window.__gfeCameraStats;
      if (stats && source instanceof CameraSource) {
        stats.detections = source.detections;
        stats.withPerson = source.withPerson;
      }
      refresh();
      if (run.workout.state().step === 'summary') {
        // Nothing left to watch: the camera goes off with the last set.
        source.close();
        return;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, [def, plan, locale, params.drive, refresh, replayId, sample]);

  // One tap from home: the tap was the start (camera permission and sound
  // unlock ride on it); the setup guide is skipped.
  const quickStarted = useRef(false);
  useEffect(() => {
    if (!alone || quickStarted.current) return;
    quickStarted.current = true;
    noteStarted();
    if (params.quick) void start();
  }, [alone, params.quick, start]);
  // After the commit that shows it: the time a person can see the number.
  const shownCount = snap?.session?.reps.shown ?? 0;
  useEffect(() => {
    if (shownCount > 0 && window.__gfeFirstCount === undefined)
      window.__gfeFirstCount = performance.now();
  }, [shownCount]);

  const step = snap?.workout.step ?? null;
  // Every change of screen: a second tap was meant for the one before.
  const paused = snap?.workout.pause ?? null;
  const phase = `${screen}-${step}-${paused ? (paused.resuming === null ? 'paused' : 'resuming') : ''}`;
  useEffect(settle, [phase]);
  useEffect(() => {
    if (screen === 'run' && step && seekRef.current)
      window.__gfeSeek = seekRef.current;
  }, [screen, step]);
  useEffect(() => {
    if (step === 'summary' || step === 'stopped') keepAwake(false);
  }, [step]);

  // What is done so far survives a call, a reload or a closed tab.
  const doneSets = snap?.workout.results.length ?? 0;
  const saveProgress = useCallback(() => {
    const run = runRef.current;
    if (!run || sample || run.workout.state().step === 'summary') return;
    const s = run.progress();
    if (s) writeDraft(idRef.current, def.id, run.workout.plan, s);
  }, [def, sample]);
  useEffect(() => {
    if (doneSets > 0) saveProgress();
  }, [doneSets, saveProgress]);
  // Leaving by the browser's back button, too: keep it, then switch off.
  const leaveRef = useRef(() => {});
  leaveRef.current = () => {
    saveProgress();
    teardown();
  };
  useEffect(
    () => () => {
      leaveRef.current();
      // React's strict mode mounts twice: the second time starts again.
      quickStarted.current = false;
    },
    []
  );
  useEffect(() => {
    const on = () => {
      if (document.visibilityState === 'hidden') saveProgress();
    };
    document.addEventListener('visibilitychange', on);
    window.addEventListener('pagehide', saveProgress);
    return () => {
      document.removeEventListener('visibilitychange', on);
      window.removeEventListener('pagehide', saveProgress);
    };
  }, [saveProgress]);

  /** Why a plan (a link's, the one before) is lower than it was. */
  const afterPainNote = painStands(workouts, def, Date.now()) &&
    samePlan(plan, lessAfterPain(exercise, plan)) && (
      <p className="note" data-testid="plan-after-pain">
        {t('plan.afterPain')}
      </p>
    );

  const now = () => clockRef.current();
  const act = (f: (run: GuidedRun, t: number) => void) => () => {
    const run = runRef.current;
    if (!run) return;
    f(run, now());
    refresh();
  };

  // ---- Screens before the camera ----
  if (screen === 'manual')
    return (
      <Manual
        key={manualRun}
        def={def}
        plan={plan}
        onExit={() => {
          voice.stopAll();
          toChoose();
        }}
        onAgain={() => {
          setPlan((p) => lessAfterPain(exercise, p));
          setManualRun((n) => n + 1);
        }}
      />
    );

  if (screen === 'choose') {
    const sug = suggestionFor(workouts, def, Date.now());
    const next = sug?.advice.plan && normalizePlan(def, sug.advice.plan);
    // What it was before: the plan this screen opens with.
    const own = startPlanFor(def, workouts, Date.now());
    const toManual = () => {
      void voice.unlock();
      setManualRun((n) => n + 1);
      setScreen('manual');
    };
    return (
      <div className="page train" data-testid="train-choose">
        <h1>{t('train.title')}</h1>
        <h2>{t('train.choose')}</h2>
        <div className="exerciseCards">
          {EXERCISE_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`exerciseCard ${id === exercise ? 'selected' : ''}`}
              aria-pressed={id === exercise}
              onClick={() => pick(id)}
              data-testid={`pick-${id}`}
            >
              <AvatarCanvas
                landmarks={startPose(id)}
                aspect={POSE_ASPECT}
                fit="contain"
                box={poseBox(startPose(id))}
                smooth={false}
                className="cardAvatar"
                label={EXERCISES[id]!.name[locale]}
              />
              <span>{EXERCISES[id]!.name[locale]}</span>
              {isBetaExercise(id) && (
                <span className="badge attention" data-testid={`beta-${id}`}>
                  {t('exercise.beta')}
                </span>
              )}
            </button>
          ))}
        </div>
        <StartSafety id={exercise} />
        {REFERENCES[exercise] && (
          <a
            className="button big lessonLink"
            href={`#/learn?exercise=${exercise}`}
            data-testid="to-lesson"
          >
            {t('lesson.open')}
          </a>
        )}
        <DraftCard />
        {sug && (
          <AdviceCard advice={sug.advice} heading={t('advice.last')}>
            {next && (
              // It stays: which one is in use shows on the buttons.
              <div className="row">
                <button
                  type="button"
                  aria-pressed={samePlan(plan, next)}
                  onClick={() => setPlan(next)}
                  data-testid="advice-use"
                >
                  {t('advice.use')}
                </button>
                {!samePlan(next, own) && (
                  <button
                    type="button"
                    aria-pressed={samePlan(plan, own)}
                    onClick={() => setPlan(own)}
                    data-testid="advice-keep"
                  >
                    {t('advice.keep')}
                  </button>
                )}
              </div>
            )}
          </AdviceCard>
        )}
        {isBetaExercise(exercise) && (
          <p className="muted small" data-testid="beta-note">
            {t('exercise.betaNote')}
          </p>
        )}
        {!sug && afterPainNote}
        <div className="steppers">
          <Stepper
            label={t('train.sets')}
            value={plan.sets}
            min={PLAN_LIMITS.sets.min}
            max={PLAN_LIMITS.sets.max}
            onChange={(v) =>
              setPlan((p) => normalizePlan(def, { ...p, sets: v }))
            }
            testId="plan-sets"
          />
          {plan.reps !== null ? (
            <Stepper
              label={t('train.reps')}
              value={plan.reps}
              min={PLAN_LIMITS.reps.min}
              max={PLAN_LIMITS.reps.max}
              onChange={(v) =>
                setPlan((p) => normalizePlan(def, { ...p, reps: v }))
              }
              testId="plan-reps"
            />
          ) : (
            <Stepper
              label={t('train.hold')}
              value={plan.holdSec ?? 30}
              min={PLAN_LIMITS.holdSec.min}
              max={PLAN_LIMITS.holdSec.max}
              onChange={(v) =>
                setPlan((p) => normalizePlan(def, { ...p, holdSec: v }))
              }
              testId="plan-hold"
            />
          )}
          <Stepper
            label={t('train.rest')}
            value={plan.restSec}
            min={PLAN_LIMITS.restSec.min}
            max={PLAN_LIMITS.restSec.max}
            onChange={(v) =>
              setPlan((p) => normalizePlan(def, { ...p, restSec: v }))
            }
            testId="plan-rest"
          />
        </div>
        {replayId && <p className="note">{t('train.source.replay')}</p>}
        <button
          type="button"
          className="primary big"
          onClick={() =>
            params.mode === 'manual' ? toManual() : setScreen('setup')
          }
          data-testid="train-next"
        >
          {t(params.mode === 'manual' ? 'manual.start' : 'train.next')}
        </button>
        <button
          type="button"
          className="big"
          onClick={() =>
            params.mode === 'manual' ? setScreen('setup') : toManual()
          }
          data-testid="train-manual"
        >
          {t(params.mode === 'manual' ? 'home.train' : 'manual.start')}
        </button>
        <MuscleInfo exercise={exercise} />
        <HistoryShort />
      </div>
    );
  }

  if (screen === 'denied' || screen === 'error') {
    return (
      <div className="page train" data-testid="camera-denied">
        <div className="wsCard inline attention">
          <StatusIcon tone="attention" size={30} />
          <div className="wsCardText">
            <div className="wsCardTitle">
              {t(
                screen === 'denied'
                  ? 'camera.deniedTitle'
                  : 'camera.failedTitle'
              )}
            </div>
            <div className="wsCardDetail" data-testid="camera-why">
              {t(
                screen === 'denied'
                  ? 'camera.deniedHow'
                  : failure.reason === 'none'
                    ? 'camera.none'
                    : failure.reason === 'busy'
                      ? 'camera.busy'
                      : 'camera.failed'
              )}
            </div>
            {screen === 'error' && failure.text && (
              <div className="muted small">{failure.text}</div>
            )}
          </div>
        </div>
        <div className="row">
          <button
            type="button"
            className="primary"
            onClick={() => setScreen('setup')}
            data-testid="camera-retry"
          >
            {t('camera.retry')}
          </button>
          <button
            type="button"
            onClick={() => {
              setManualRun((n) => n + 1);
              setScreen('manual');
            }}
            data-testid="denied-manual"
          >
            {t('manual.start')}
          </button>
          <a className="button" href="#/preview">
            {t('camera.toPreview')}
          </a>
        </div>
      </div>
    );
  }

  // ---- Setup guide, then the full-screen workout (the video stays mounted) ----
  const w = snap?.workout ?? null;
  const sess = snap?.session ?? null;
  const setNo = w ? Math.min(w.setIndex + 1, w.plan.sets) : 1;
  const title = def.name[locale];
  // Between sets the number of the next one would read as already begun.
  const label =
    w?.step === 'rest'
      ? t('rest')
      : w?.step === 'summary'
        ? t('workout.summary')
        : fillSlots(t('setOf'), {
            n: String(setNo),
            m: String((w?.plan ?? plan).sets),
          });
  const scope = commentScope(
    def,
    def.camera.view === 'front' ? 'front' : 'side',
    SESSION_CONTENT.coverage,
    locale
  );
  /** What the set in progress already has, for the pause sheet. */
  const doneText = (() => {
    if (!sess) return null;
    if (sess.hold)
      return fillSlots(t('pause.held'), {
        n: String(Math.floor(sess.hold.heldMs / 1000)),
      });
    // A rep still being confirmed is not promised as counted.
    const { confirmed, shown } = sess.reps;
    const counted = fillSlots(t('pause.counted'), { n: String(confirmed) });
    return shown > confirmed
      ? `${counted} ${fillSlots(t('pause.confirming'), { n: String(shown - confirmed) })}`
      : counted;
  })();
  let overlay: ReactNode = null;
  let quiet = true;
  if (screen === 'setup' || screen === 'starting') {
    overlay = (
      <Sheet
        key="setup"
        label={t(sample ? 'sample.title' : 'setup.title')}
        testId="setup"
      >
        <h2>{t(sample ? 'sample.title' : 'setup.title')}</h2>
        {sample ? (
          <p className="note">{t('sample.note')}</p>
        ) : (
          <>
            <StartSafety id={exercise} />
            {afterPainNote}
            <SetupGuide def={def} id={exercise} />
            {def.mode === 'hold' && (
              <p data-testid="hold-clock">
                {clockText(exercise, SESSION_CONTENT.coverage, locale)}
              </p>
            )}
            {replayId && <p className="note">{t('train.source.replay')}</p>}
          </>
        )}
        <p className="note">{t('setup.audio')}</p>
        {screen === 'starting' && !replayId && (
          <p className="note">
            {t('camera.loading')} {t('camera.picking')}
          </p>
        )}
        <div className="row">
          <button
            type="button"
            className="primary big"
            disabled={screen === 'starting'}
            onClick={() => void start()}
            data-testid="setup-start"
          >
            {replayId ? t('setup.startReplay') : t('setup.start')}
          </button>
          <button type="button" onClick={exit} data-testid="stop">
            {t('stop')}
          </button>
        </div>
        <h3>{t('lesson.camera')}</h3>
        <ScopeList scope={scope} />
        <MuscleInfo exercise={exercise} />
      </Sheet>
    );
  } else if (w?.step === 'precheck') {
    overlay = (
      <Sheet
        key="precheck"
        label={t('precheck.title')}
        className="compact"
        overlay="low"
      >
        <StartSafety id={exercise} />
        <PrecheckList items={snap?.precheck ?? []} />
        <p className="wsHold" data-testid="hold">
          {t('precheck.hold')}{' '}
          {snap && snap.heldMs > 0 ? `${seconds(snap.heldMs, locale)} s` : ''}
        </p>
        <div className="row">
          <button
            type="button"
            onClick={act((r, n) => r.skip(n))}
            data-testid="skip"
          >
            {t('skip')}
          </button>
          <button type="button" onClick={exit} data-testid="stop">
            {t('stop')}
          </button>
        </div>
      </Sheet>
    );
  } else if (w?.pause && w.pause.resuming === null) {
    overlay = (
      <PauseSheet
        reason={w.pause.reason}
        done={w.step === 'set' ? doneText : null}
        onResume={act((r, n) => r.resume(n))}
        onEnd={() => endNow('early')}
        onDiscomfort={() => endNow('discomfort')}
      />
    );
  } else if (w?.pause) {
    // 3-2-1 back into the same set: the count on the screen stays.
    overlay = (
      <div className="wsOverlay center">
        <div
          className="countdown"
          data-testid="countdown"
          aria-live="assertive"
        >
          {w.pause.resuming}
        </div>
        <div className="row">
          <button
            type="button"
            onClick={act((r, n) => r.pause(n))}
            data-testid="not-ready"
          >
            {t('countdown.notReady')}
          </button>
        </div>
      </div>
    );
  } else if (w?.step === 'countdown') {
    overlay = (
      <div className="wsOverlay center">
        <div
          className="countdown"
          data-testid="countdown"
          aria-live="assertive"
        >
          {w.countdown}
        </div>
        <div className="row">
          <button
            type="button"
            onClick={act((r, n) => r.skip(n))}
            data-testid="skip"
          >
            {t('skip')}
          </button>
          <button
            type="button"
            onClick={act((r, n) =>
              w.setIndex > 0 ? r.extendRest(n) : r.pause(n)
            )}
            data-testid="not-ready"
          >
            {t('countdown.notReady')}
          </button>
          <button
            type="button"
            onClick={() => endNow('early')}
            data-testid="stop"
          >
            {t('stop')}
          </button>
        </div>
      </div>
    );
  } else if (w?.step === 'set') {
    quiet = false;
  } else if (w?.step === 'rest' && w.rest) {
    const last = snap?.lastSet?.summary ?? null;
    overlay = (
      <RestSheet
        w={w}
        onReady={act((r, n) => r.skip(n))}
        onMore={act((r, n) => r.extendRest(n))}
        onRate={(i, e) => act((r) => r.rate(i, e))()}
        onEnd={() => endNow('early')}
        onDiscomfort={() => endNow('discomfort')}
        last={
          last && (
            <div className="lastSet" data-testid="last-set">
              <p className="mLabel">{t('rest.last')}</p>
              {def.mode === 'rep' ? (
                <>
                  <Coverage
                    s={{
                      counted: last.confirmedReps,
                      assessed: last.assessedReps,
                      missed: last.missed,
                    }}
                    graded={last.graded}
                  />
                  <BlindNote
                    sets={[{ counted: last.confirmedReps, blind: last.blind }]}
                  />
                </>
              ) : (
                <>
                  <p>
                    {t('summary.held')}: {heldSeconds(last.heldMs ?? 0, locale)}{' '}
                    {t('unit.s')}
                  </p>
                  <StoppedNote sets={[last]} exercise={exercise} />
                </>
              )}
              {last.unconfirmedReps > 0 && (
                <p className="muted small" data-testid="unconfirmed">
                  {fillSlots(t('summary.unconfirmed'), {
                    n: String(last.unconfirmedReps),
                  })}
                </p>
              )}
              {last.mainCorrection && (
                <p>
                  <strong>{t('summary.main')}:</strong>{' '}
                  {mainCorrectionText(last, locale)}
                </p>
              )}
            </div>
          )
        }
      >
        {snap?.lastKnee && (
          <KneeReport report={snap.lastKnee} exercise={exercise} />
        )}
        <SetMuscles
          exercise={exercise}
          work={snap?.lastMuscles ?? null}
          counted={countedOf(snap?.lastSet ?? null)}
        />
      </RestSheet>
    );
  } else if (w?.step === 'summary' && w.summary) {
    const s = w.summary;
    const reels = runRef.current?.reels() ?? [];
    const hurt = s.end === 'discomfort';
    const worked = s.sets.length > 0;
    overlay = (
      // Saying on the summary that something hurts opens it anew, at the top.
      <Sheet
        key={`summary-${hurt}`}
        label={t('workout.summary')}
        testId="workout-summary"
        data={{ end: s.end }}
      >
        {hurt && <DiscomfortCard />}
        {sample && (
          <p className="note" data-testid="sample-note">
            {t('sample.note')}
          </p>
        )}
        {worked && (
          <>
            <h2>{t('workout.summary')}</h2>
            {s.end === 'early' && (
              <p data-testid="ended-early">
                {fillSlots(t('workout.early'), {
                  n: String(s.sets.length),
                  m: String(w.plan.sets),
                })}
              </p>
            )}
            <dl>
              {def.mode === 'rep' ? (
                <>
                  <dt>{t('counted')}</dt>
                  <dd data-testid="workout-counted">
                    {s.counted} {t('unit.reps')}
                  </dd>
                  {s.graded && (
                    <>
                      <dt className="whole">{t('workout.perSet')}</dt>
                      <dd className="whole" data-testid="workout-per-set">
                        {s.sets
                          .map(
                            (x, i) =>
                              `${fillSlots(t('setOf'), { n: String(i + 1), m: String(w.plan.sets) })}: ${x.assessed > 0 ? fillSlots(t('outOf'), { n: String(x.goodForm), m: String(x.assessed) }) : t('noData')}`
                          )
                          .join(' · ')}
                      </dd>
                    </>
                  )}
                </>
              ) : (
                <>
                  <dt>{t('summary.held')}</dt>
                  <dd>
                    {heldSeconds(s.heldMs ?? 0, locale)} {t('unit.s')}
                  </dd>
                  {s.sets.length > 1 && (
                    <>
                      <dt className="whole">{t('workout.heldPerSet')}</dt>
                      <dd className="whole" data-testid="workout-per-set">
                        {s.sets
                          .map(
                            (x, i) =>
                              `${fillSlots(t('setOf'), { n: String(i + 1), m: String(w.plan.sets) })}: ${heldSeconds(x.heldMs ?? 0, locale)} ${t('unit.s')}`
                          )
                          .join(' · ')}
                      </dd>
                    </>
                  )}
                </>
              )}
              {s.avgTempo && (
                <>
                  <dt>{t('summary.tempo')}</dt>
                  <dd>
                    <Tempo tempo={s.avgTempo} />
                  </dd>
                </>
              )}
            </dl>
            {s.unconfirmed > 0 && (
              <p className="muted small" data-testid="unconfirmed">
                {fillSlots(
                  t(s.counted > 0 ? 'workout.unconfirmed' : 'workout.tooFew'),
                  { n: String(s.unconfirmed) }
                )}
              </p>
            )}
            {def.mode === 'rep' ? (
              <>
                <Coverage s={s} graded={s.graded} skipCount />
                {s.source === 'camera' && <BlindNote sets={s.sets} />}
              </>
            ) : (
              <StoppedNote sets={s.sets} exercise={exercise} />
            )}
          </>
        )}
        {worked && !hurt && def.mode === 'rep' && s.graded && (
          <CorrectionCard
            correction={s.correction}
            counted={s.counted}
            assessed={s.assessed}
            graded={s.graded}
            title={t('workout.correction')}
            testId="workout-correction"
          />
        )}
        {worked && !hurt && def.mode === 'hold' && s.correction && (
          <CorrectionCard
            correction={withTime(
              s.correction,
              s.correctionSec,
              SESSION_CONTENT.coverage,
              locale
            )}
            counted={0}
            assessed={0}
            graded={s.graded}
            title={t('workout.correction')}
            testId="workout-correction"
          />
        )}
        {!sample && (
          <AfterWorkout
            w={w}
            s={s}
            exercise={exercise}
            id={idRef.current}
            onRate={(i, e) => act((r) => r.rate(i, e))()}
            onDiscomfort={() => endNow('discomfort')}
          />
        )}
        {snap?.lastKnee && (
          <KneeReport report={snap.lastKnee} exercise={exercise} />
        )}
        {!hurt && (
          <>
            <SetMuscles
              exercise={exercise}
              work={snap?.lastMuscles ?? null}
              counted={countedOf(snap?.lastSet ?? null)}
            />
            {!sample && s.end === 'done' && <InstallPrompt />}
            {!sample && (
              <SummaryShare
                reels={reels}
                summary={s}
                name={title}
                mode={def.mode}
                challenge={challenge}
              />
            )}
          </>
        )}
        <div className="row">
          {!hurt && (
            <button
              type="button"
              className="primary"
              onClick={() => {
                localData.close(idRef.current);
                setPlan((p) => lessAfterPain(exercise, p));
                teardown();
                setSnap(null);
                setScreen('setup');
              }}
              data-testid="again"
            >
              {t('workout.again')}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              localData.close(idRef.current);
              exit();
            }}
            data-testid="change"
          >
            {t(hurt ? 'workout.close' : 'workout.change')}
          </button>
        </div>
      </Sheet>
    );
  }

  const frame = snap?.frame ?? null;
  const src = sourceRef.current;
  const aspect = frame
    ? frame.width / frame.height
    : src
      ? src.aspect()
      : 16 / 9;
  const camera = !replayId;
  return (
    <div data-testid="guided" data-step={w?.step ?? screen}>
      <WorkoutScreen
        title={title}
        setLabel={w ? label : null}
        def={def}
        muscles={snap?.muscles ?? null}
        state={sess}
        frame={frame}
        cameraStalled={
          !!snap?.cameraStalled &&
          !w?.pause &&
          (w?.step === 'precheck' ||
            w?.step === 'countdown' ||
            w?.step === 'set')
        }
        aspect={aspect}
        fit={camera && showVideo ? 'cover' : 'contain'}
        stage={!(camera && showVideo)}
        mirrored={camera}
        videoRef={camera ? videoRef : undefined}
        showVideo={camera && showVideo}
        onToggleVideo={camera ? () => setShowVideo((v) => !v) : undefined}
        muted={voiceState.muted}
        onToggleMute={voiceState.toggle}
        role={t(camera ? 'role.live' : 'role.replay')}
        onExit={() => {
          // Leaving in the middle never throws away what was done.
          const st = w?.step;
          if (st === 'set' || st === 'rest' || st === 'countdown')
            endNow('early');
          else {
            if (st === 'summary') localData.close(idRef.current);
            exit();
          }
        }}
        processor={processor}
        quiet={quiet}
        phase={phase}
        overlay={overlay}
        actions={
          w?.step === 'set' ? (
            <>
              <button
                type="button"
                onClick={act((r, n) => r.pause(n))}
                data-testid="pause-button"
              >
                {t('pause.button')}
              </button>
              <button
                type="button"
                className="primary"
                onClick={act((r, n) => r.finishSet(n))}
                data-testid="finish-set"
              >
                {t('set.finish')}
              </button>
            </>
          ) : null
        }
      />
    </div>
  );
}
