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
  defaultPlan,
  fillSlots,
  normalizePlan,
  PLAN_LIMITS,
  type WorkoutPlan,
  type WorkoutSummary,
} from '@gfe/session';
import { CameraError, CameraSource } from '../lib/cameraSource';
import {
  EXERCISES,
  EXERCISE_IDS,
  isBetaExercise,
  START_SAFETY,
  type ExerciseId,
} from '../lib/content';
import { GuidedRun, type GuidedSnapshot } from '../lib/guidedRun';
import { clock, seconds, useI18n } from '../lib/i18n';
import { POSE_ASPECT, poseBox, startPose } from '../lib/poses';
import { KneeReport } from '../components/KneeReport';
import { loadFrames } from '../lib/preview';
import { ReplaySource, type FrameSource } from '../lib/sources';
import { useVoice, voice } from '../lib/voice';
import { keepAwake } from '../lib/wakeLock';
import { AvatarCanvas } from '../components/AvatarCanvas';
import { PrecheckList } from '../components/PrecheckList';
import { SetupGuide } from '../components/SetupGuide';
import { MuscleInfo, SetMuscles } from '../components/Muscles';
import { StartSafety } from '../components/StartSafety';
import { StatusIcon } from '../components/StatusIcon';
import {
  countedOf,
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
import type { Reel, ShareInput } from '../lib/share/reel';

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

const HISTORY_KEY = 'gfe.history.v1';

type HistoryEntry = {
  date: string;
  exercise: string;
  sets: Array<{ counted: number; goodForm: number }>;
};

function readHistory(): HistoryEntry[] {
  try {
    return JSON.parse(
      localStorage.getItem(HISTORY_KEY) ?? '[]'
    ) as HistoryEntry[];
  } catch {
    return [];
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

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  testId,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  testId: string;
}) {
  const { t } = useI18n();
  return (
    <div className="stepper" data-testid={testId}>
      <span className="stepLabel">{label}</span>
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={`${t('train.less')}: ${label}`}
      >
        −
      </button>
      <output className="stepValue">{value}</output>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={`${t('train.more')}: ${label}`}
      >
        +
      </button>
    </div>
  );
}

/** The reel with the most reps (the last one on a tie). */
export function pickReel(reels: readonly Reel[]): Reel | null {
  let best: Reel | null = null;
  for (const r of reels)
    if (r.frames.length && (!best || r.reps.length >= best.reps.length))
      best = r;
  return best;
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
    if (!reel) return null;
    return {
      reel,
      stats: {
        exercise: reel.exercise,
        name,
        counted: summary.counted,
        goodForm: mode === 'rep' ? summary.goodForm : null,
        heldSec:
          mode === 'hold' ? Math.round((summary.heldMs ?? 0) / 1000) : null,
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
    normalizePlan(EXERCISES[initial]!, {
      ...defaultPlan(EXERCISES[initial]!),
      ...(params.sets !== undefined ? { sets: params.sets } : {}),
      ...(params.reps !== undefined ? { reps: params.reps } : {}),
      ...(params.hold !== undefined ? { holdSec: params.hold } : {}),
      ...(params.rest !== undefined ? { restSec: params.rest } : {}),
    })
  );
  const [screen, setScreen] = useState<
    'choose' | 'setup' | 'starting' | 'run' | 'denied' | 'error'
  >(params.go || params.quick ? 'setup' : 'choose');
  const [snap, setSnap] = useState<GuidedSnapshot | null>(null);
  const [processor, setProcessor] = useState<ProcessorInfo | null>(null);
  const [showVideo, setShowVideo] = useState(true);
  const [keep, setKeep] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>(() =>
    typeof localStorage === 'undefined' ? [] : readHistory()
  );
  const [errorText, setErrorText] = useState('');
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const runRef = useRef<GuidedRun | null>(null);
  const sourceRef = useRef<FrameSource | null>(null);
  const clockRef = useRef<() => number>(() => performance.now());
  // The script clock (`drive=1`). Published on `window` only after the run
  // screen has been committed (effect below), so a script that sees
  // `__gfeSeek` also sees the run's first step in the DOM (R14-web: the
  // WebKit flake of QC-R13 was a test reading `starting` here).
  const seekRef = useRef<((ms: number) => Promise<number>) | null>(null);

  const pick = (id: ExerciseId) => {
    setExercise(id);
    setPlan(defaultPlan(EXERCISES[id]!));
  };

  const teardown = useCallback(() => {
    sourceRef.current?.close();
    sourceRef.current = null;
    runRef.current = null;
    seekRef.current = null;
    keepAwake(false);
    delete window.__gfeSeek;
  }, []);
  useEffect(() => teardown, [teardown]);

  const exit = useCallback(() => {
    runRef.current?.stop(clockRef.current());
    teardown();
    voice.stopAll();
    setSnap(null);
    setScreen('choose');
  }, [teardown]);

  const refresh = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    const s = run.snapshot();
    setSnap(s);
  }, []);

  // Start: the person's tap. Sound unlocks here; the camera opens here.
  const start = useCallback(async () => {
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
        const cam = await CameraSource.open(v);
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
      if (e instanceof CameraError && e.reason === 'denied')
        setScreen('denied');
      else {
        setErrorText(String(e instanceof Error ? e.message : e));
        setScreen('error');
      }
      return;
    }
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
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, [def, plan, locale, params.drive, refresh, replayId]);

  // One tap from home: the tap was the start (camera permission and sound
  // unlock ride on it); the setup guide is skipped.
  const quickStarted = useRef(false);
  useEffect(() => {
    if (!params.quick || quickStarted.current) return;
    quickStarted.current = true;
    void start();
  }, [params.quick, start]);
  // After the commit that shows it: the time a person can see the number.
  const shownCount = snap?.session?.reps.shown ?? 0;
  useEffect(() => {
    if (shownCount > 0 && window.__gfeFirstCount === undefined)
      window.__gfeFirstCount = performance.now();
  }, [shownCount]);

  const step = snap?.workout.step ?? null;
  useEffect(() => {
    if (screen === 'run' && step && seekRef.current)
      window.__gfeSeek = seekRef.current;
  }, [screen, step]);
  useEffect(() => {
    if (step === 'summary' || step === 'stopped') keepAwake(false);
  }, [step]);

  const now = () => clockRef.current();
  const act = (f: (run: GuidedRun, t: number) => void) => () => {
    const run = runRef.current;
    if (!run) return;
    f(run, now());
    refresh();
  };

  // ---- Screens before the camera ----
  if (screen === 'choose') {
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
        <MuscleInfo exercise={exercise} />
        {isBetaExercise(exercise) && (
          <p className="muted small" data-testid="beta-note">
            {t('exercise.betaNote')}
          </p>
        )}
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
          onClick={() => setScreen('setup')}
          data-testid="train-next"
        >
          {t('train.next')}
        </button>
        <section className="history">
          <h2>{t('history.title')}</h2>
          {history.length === 0 ? (
            <p className="muted">{t('history.empty')}</p>
          ) : (
            <>
              <ul>
                {history.map((h, i) => (
                  <li key={i}>
                    {new Date(h.date).toLocaleDateString(locale)} ·{' '}
                    {EXERCISES[h.exercise]?.name[locale] ?? h.exercise} ·{' '}
                    {h.sets.map((s) => `${s.goodForm}/${s.counted}`).join(', ')}
                  </li>
                ))}
              </ul>
              <button
                data-testid="history-delete"
                type="button"
                onClick={() => {
                  localStorage.removeItem(HISTORY_KEY);
                  setHistory([]);
                }}
              >
                {t('history.delete')}
              </button>
            </>
          )}
        </section>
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
              {screen === 'denied'
                ? t('camera.deniedTitle')
                : t('camera.denied')}
            </div>
            <div className="wsCardDetail">
              {screen === 'denied' ? t('camera.deniedHow') : errorText}
            </div>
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
  const label = fillSlots(t('setOf'), {
    n: String(setNo),
    m: String(plan.sets),
  });
  let overlay: ReactNode = null;
  let quiet = true;
  if (screen === 'setup' || screen === 'starting') {
    overlay = (
      <div className="wsOverlay scroll">
        <section className="wsSheet" data-testid="setup">
          <h2>{t('setup.title')}</h2>
          <StartSafety id={exercise} />
          <SetupGuide def={def} id={exercise} />
          {replayId && <p className="note">{t('train.source.replay')}</p>}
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
          <MuscleInfo exercise={exercise} />
        </section>
      </div>
    );
  } else if (w?.step === 'precheck') {
    overlay = (
      <div className="wsOverlay low">
        <section className="wsSheet compact">
          <StartSafety id={exercise} />
          <PrecheckList items={snap?.precheck ?? []} />
          <p className="wsHold" data-testid="hold">
            {t('precheck.hold')}{' '}
            {snap && snap.heldMs > 0 ? `${seconds(snap.heldMs, locale)} s` : ''}
          </p>
          <div className="row">
            <button
              type="button"
              className="primary"
              onClick={act((r, n) => r.skip(n))}
              data-testid="skip"
            >
              {t('skip')}
            </button>
            <button type="button" onClick={exit} data-testid="stop">
              {t('stop')}
            </button>
          </div>
        </section>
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
          <button type="button" onClick={exit} data-testid="stop">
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
      <div className="wsOverlay scroll">
        <section className="wsSheet" data-testid="rest">
          <h2>{t('rest')}</h2>
          <div className="restValue" data-testid="rest-clock">
            {clock(w.rest.remainingMs)}
          </div>
          {last && (
            <dl>
              <dt>{t('rest.last')}</dt>
              <dd>
                {t('counted')} {last.confirmedReps} · {t('goodForm')}{' '}
                {last.goodFormReps}/{last.confirmedReps}
                {last.unconfirmedReps > 0 && (
                  <span className="muted small" data-testid="unconfirmed">
                    {' '}
                    (
                    {fillSlots(t('summary.unconfirmed'), {
                      n: String(last.unconfirmedReps),
                    })}
                    )
                  </span>
                )}
              </dd>
              {last.mainCorrection && (
                <>
                  <dt>{t('summary.main')}</dt>
                  <dd>{last.mainCorrection}</dd>
                </>
              )}
            </dl>
          )}
          {snap?.lastKnee && (
            <KneeReport report={snap.lastKnee} exercise={exercise} />
          )}
          <SetMuscles
            exercise={exercise}
            work={snap?.lastMuscles ?? null}
            counted={countedOf(snap?.lastSet ?? null)}
          />
          <p className="muted">
            {t('rest.next')}:{' '}
            {fillSlots(t('setOf'), { n: String(setNo), m: String(plan.sets) })}
          </p>
          <div className="row">
            <button
              type="button"
              className="primary"
              onClick={act((r, n) => r.skip(n))}
              data-testid="skip"
            >
              {t('rest.skip')}
            </button>
            <button type="button" onClick={exit} data-testid="stop">
              {t('stop')}
            </button>
          </div>
        </section>
      </div>
    );
  } else if (w?.step === 'summary' && w.summary) {
    const s = w.summary;
    const reels = runRef.current?.reels() ?? [];
    overlay = (
      <div className="wsOverlay scroll">
        <section className="wsSheet" data-testid="workout-summary">
          <h2>{t('workout.summary')}</h2>
          <dl>
            {def.mode === 'rep' ? (
              <>
                <dt>{t('counted')}</dt>
                <dd data-testid="workout-counted">
                  {s.counted} {t('unit.reps')}
                </dd>
                <dt>{t('workout.perSet')}</dt>
                <dd data-testid="workout-per-set">
                  {s.sets
                    .map(
                      (x, i) =>
                        `${fillSlots(t('setOf'), { n: String(i + 1), m: String(s.sets.length) })}: ${x.goodForm}/${x.counted}`
                    )
                    .join(' · ')}
                </dd>
              </>
            ) : (
              <>
                <dt>{t('summary.held')}</dt>
                <dd>
                  {seconds(s.heldMs ?? 0, locale)} {t('unit.s')}
                </dd>
              </>
            )}
            {s.avgTempo && (
              <>
                <dt>{t('summary.tempo')}</dt>
                <dd>
                  {seconds(s.avgTempo.downMs, locale)} ·{' '}
                  {seconds(s.avgTempo.holdMs, locale)} ·{' '}
                  {seconds(s.avgTempo.upMs, locale)} {t('unit.s')}
                </dd>
              </>
            )}
          </dl>
          <div
            className={`wsCard inline ${s.correction ? 'attention' : 'ok'}`}
            data-testid="workout-correction"
          >
            <StatusIcon tone={s.correction ? 'attention' : 'ok'} size={26} />
            <div className="wsCardText">
              <div className="wsCardTitle">
                {s.correction ? t('workout.correction') : t('summary.none')}
              </div>
              {s.correction && (
                <div className="wsCardDetail">{s.correction}</div>
              )}
            </div>
          </div>
          {snap?.lastKnee && (
            <KneeReport report={snap.lastKnee} exercise={exercise} />
          )}
          <SetMuscles
            exercise={exercise}
            work={snap?.lastMuscles ?? null}
            counted={countedOf(snap?.lastSet ?? null)}
          />
          <InstallPrompt />
          <SummaryShare
            reels={reels}
            summary={s}
            name={title}
            mode={def.mode}
            challenge={challenge}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={keep}
              onChange={(e) => {
                const on = e.target.checked;
                setKeep(on);
                const entry: HistoryEntry = {
                  date: new Date().toISOString(),
                  exercise,
                  sets: s.sets.map((x) => ({
                    counted: x.counted,
                    goodForm: x.goodForm,
                  })),
                };
                const next = on
                  ? [entry, ...readHistory()].slice(0, 20)
                  : readHistory().filter((h) => h.date !== history[0]?.date);
                if (next.length)
                  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
                else localStorage.removeItem(HISTORY_KEY);
                setHistory(next);
              }}
              data-testid="history-keep"
            />
            {t('history.keep')}
          </label>
          <div className="row">
            <button
              type="button"
              className="primary"
              onClick={() => {
                teardown();
                setSnap(null);
                setScreen('setup');
              }}
              data-testid="again"
            >
              {t('workout.again')}
            </button>
            <button type="button" onClick={exit} data-testid="change">
              {t('workout.change')}
            </button>
          </div>
        </section>
      </div>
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
        aspect={aspect}
        fit={camera && showVideo ? 'cover' : 'contain'}
        stage={!(camera && showVideo)}
        mirrored={camera}
        videoRef={camera ? videoRef : undefined}
        showVideo={camera && showVideo}
        onToggleVideo={camera ? () => setShowVideo((v) => !v) : undefined}
        muted={voiceState.muted}
        onToggleMute={voiceState.toggle}
        onExit={exit}
        processor={processor}
        quiet={quiet}
        overlay={overlay}
        actions={
          w?.step === 'set' ? (
            <button
              type="button"
              className="primary"
              onClick={act((r, n) => r.finishSet(n))}
              data-testid="finish-set"
            >
              {t('set.finish')}
            </button>
          ) : null
        }
      />
    </div>
  );
}
