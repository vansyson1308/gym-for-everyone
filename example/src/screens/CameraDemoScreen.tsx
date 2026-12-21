/**
 * Camera demo under "Thử nghiệm": the 22 v1 exercises from content/exercises
 * run through the TS core (@gfe/core). Native code only detects the pose;
 * reps, holds, form cues (Vietnamese, from _cues.json) and the summary come
 * from the engine. A stats panel shows frame → event latency for M1-9.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  useCameraDevice,
  useCameraPermission,
  type CameraSessionConfig,
} from 'react-native-vision-camera';
import {
  gfeDevice,
  nitroPoseExercises,
} from 'react-native-nitro-pose-exercises';
import { monotonicT, sensorAgeMs } from '../camera-demo/sensorTime';
import {
  poseFrameFromDetector,
  sourceSupport,
  type EngineSnapshot,
  type ExerciseDef,
  type Landmark,
  type SetSummary,
} from '@gfe/core';
import {
  DEFAULT_PIPELINE,
  SkeletonCameraView,
  type CameraPipeline,
  type DetectionResult,
  type PipelineCounters,
} from '../camera-demo/SkeletonCameraView';
import { styles } from '../camera-demo/camera-styles';
import { getFramingStatus } from '../camera-demo/framing';
import { sourceNotice } from '../camera-demo/sourceNotice';
import { LatencyTracker, type LatencySummary } from '../camera-demo/latency';
import {
  DemoSession,
  type DemoMessage,
  type FaultCount,
} from '../camera-demo/session';
import {
  APP_EXERCISES,
  CUES,
  isBeta,
  startSafety,
  V1_EXERCISES,
} from '../content/exercises';
import {
  applyDetector,
  type DetectorId,
  poseSourceOf,
  usableDetector,
} from '../detectors';
import { buildDetectors } from '../buildDetectors';
import { diag, logPerf, safeDeviceInfo } from '../diagnostics';
import {
  parseTimings,
  PerfSampler,
  type PerfSample,
} from '../diagnostics/perf';
import { useI18n, type MessageKey } from '../i18n';
import { useExperimentSettings } from '../settings/experimentSettings';

type AppPhase = 'setup' | 'active' | 'results';

type ActiveView = {
  posture: EngineSnapshot['posture'];
  phase: string | null;
  reps: number;
  /** Counted reps short of the target range (counter v2, ADR-0004). */
  partial: number;
  /** R11 temporary line: provisional count before a set opens (ADR-0011). */
  pending: number | null;
  heldSec: number;
  message: DemoMessage | null;
  framingHint: MessageKey | null;
};

const EMPTY_VIEW: ActiveView = {
  posture: 'unknown',
  phase: null,
  reps: 0,
  partial: 0,
  pending: null,
  heldSec: 0,
  message: null,
  framingHint: 'framing.noPerson',
};

const PHASE_KEYS: Record<string, MessageKey> = {
  up: 'camera.phaseUp',
  down: 'camera.phaseDown',
  hold: 'camera.phaseHold',
};

const fmt = (x: number | null | undefined, digits = 0) =>
  x === null || x === undefined ? '–' : x.toFixed(digits);

/**
 * Device-lab auto run (test build only, Test Lab game loop scenario 1): start
 * the given exercise as soon as the detector is ready, stop after `seconds`.
 */
export type AutoRun = {
  exerciseId: string;
  seconds: number;
  onDone: (summary: SetSummary | null) => void;
  /** ADR-0006 candidate for this run (R08 camera loop); default: setting. */
  detector?: DetectorId;
  /** Every GFE_PERF sample of the run (R08: written to the device-lab folder). */
  onSample?: (sample: PerfSample) => void;
  /** Android camera pipeline for this run (R10 Part C); default: worker. */
  pipeline?: CameraPipeline;
};

export function CameraDemoScreen({
  onBack,
  auto,
}: {
  onBack: () => void;
  auto?: AutoRun;
}) {
  const { t, locale } = useI18n();
  const settings = useExperimentSettings();
  const { hasPermission, requestPermission } = useCameraPermission();
  const [cameraPosition, setCameraPosition] = useState<'front' | 'back'>(
    'front'
  );
  const device = useCameraDevice(cameraPosition);

  const [exercise, setExercise] = useState<ExerciseDef>(
    () =>
      APP_EXERCISES.find((e) => e.id === auto?.exerciseId) ?? V1_EXERCISES[3]!
  );
  const [appPhase, setAppPhase] = useState<AppPhase>('setup');
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<ActiveView>(EMPTY_VIEW);
  const [summary, setSummary] = useState<SetSummary | null>(null);
  const [faults, setFaults] = useState<FaultCount[]>([]);
  const [stats, setStats] = useState<LatencySummary | null>(null);
  const [detectFps, setDetectFps] = useState<number | null>(null);

  const sessionRef = useRef<DemoSession | null>(null);
  const trackerRef = useRef(new LatencyTracker());
  /** Last engine time (sensor clock, ms), so it never goes back (R09). */
  const lastTRef = useRef<number | null>(null);
  const lastLmRef = useRef<Landmark[] | null>(null);
  const viewKeyRef = useRef('');
  const detectRef = useRef<{ t: number; n: number } | null>(null);
  const perfRef = useRef(new PerfSampler('camera'));
  const fallbackLoggedRef = useRef(false);
  const delegateLoggedRef = useRef(false);
  /** GFE_DIAG sensor-clock lines logged this session (resolved, unknown). */
  const clockLoggedRef = useRef({ known: false, unknown: false });
  const formatLoggedRef = useRef(false);
  const countersRef = useRef<(() => PipelineCounters) | null>(null);
  const errorsLoggedRef = useRef(0);

  // Test Lab camera loop (R08): each segment runs one ADR-0006 candidate.
  // A loop plan names its detector as is (a missing one shows up as
  // detector-error); a setting falls back to the default when this build
  // does not carry it (docs/adr/0007-slim-apk.md).
  const detector: DetectorId =
    auto?.detector ?? usableDetector(settings.detector, buildDetectors());
  const src = poseSourceOf(detector, Platform.OS === 'ios' ? 'ios' : 'android');
  const pipeline: CameraPipeline = auto?.pipeline ?? DEFAULT_PIPELINE;

  useEffect(() => {
    if (!hasPermission) requestPermission();
  }, [hasPermission, requestPermission]);

  // (Re)create the detector when the model setting changes.
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    const t0 = Date.now();
    fallbackLoggedRef.current = false;
    delegateLoggedRef.current = false;
    clockLoggedRef.current = { known: false, unknown: false };
    applyDetector(nitroPoseExercises, detector)
      .then(() => {
        diag.log('detector-init', { model: detector, ms: Date.now() - t0 });
        if (!cancelled) setReady(true);
      })
      .catch((e: unknown) => {
        diag.log('detector-error', { model: detector, message: String(e) });
        if (!cancelled) setReady(false);
      });
    return () => {
      cancelled = true;
      try {
        nitroPoseExercises.release();
      } catch {}
    };
  }, [detector]);

  useEffect(() => {
    sessionRef.current?.setLocale(locale);
  }, [locale]);

  const onDetection = useCallback(
    (r: DetectionResult) => {
      const session = sessionRef.current;
      if (!session) return;
      const tJs = Date.now();
      // R09: engine time = the frame's sensor timestamp. A frame without
      // one is skipped rather than mixed in on another clock.
      if (r.tSensor === null) return;
      const tCore = monotonicT(r.tSensor, lastTRef.current);
      lastTRef.current = tCore;
      const frame = r.pose ? poseFrameFromDetector(r.pose, tCore, src) : null;
      const state = session.handle(frame, tCore);
      const tEvent = Date.now();
      let sensorLagMs: number | null = null;
      let clocks: { monotonicMs: number; realtimeMs: number } | null = null;
      try {
        clocks = gfeDevice.sensorClocksMs();
        sensorLagMs = sensorAgeMs(r.tSensor, r.sensorClock, clocks);
      } catch {
        sensorLagMs = null;
      }
      // GFE_DIAG (R10 Part C): the first result whose sensor clock is
      // known, and the first whose is not, with both clocks read now, so a
      // missing sensor → event latency can be explained from the log.
      const logged = clockLoggedRef.current;
      const known = r.sensorClock !== null;
      if (known ? !logged.known : !logged.unknown) {
        clockLoggedRef.current = {
          ...logged,
          [known ? 'known' : 'unknown']: true,
        };
        diag.log('sensor-clock', {
          sensorClock: r.sensorClock,
          tSensor: r.tSensor,
          monotonicMs: clocks?.monotonicMs ?? null,
          realtimeMs: clocks?.realtimeMs ?? null,
          arriveMs: r.arriveMs,
        });
      }
      const hadRep = state.events.some((e) => e.type === 'REP_DONE');
      if (r.pose) {
        trackerRef.current.record(
          {
            tFrame: r.tFrame,
            tDetected: r.tDetected,
            tJs,
            tEvent,
            inferenceMs: r.pose.inferenceMs,
            sensorToEventMs: sensorLagMs,
          },
          hadRep
        );
      }
      const d = detectRef.current;
      if (!d) detectRef.current = { t: tJs, n: r.detections };
      else if (tJs - d.t >= 1000) {
        setDetectFps(((r.detections - d.n) * 1000) / (tJs - d.t));
        detectRef.current = { t: tJs, n: r.detections };
      }
      lastLmRef.current = frame?.lm ?? null;

      // MT-4: one GFE_PERF sample per second (numbers only), with the
      // latency split of R10 Part C.
      perfRef.current.result(
        tEvent,
        r.inferenceMs,
        tEvent - r.tDetected,
        sensorLagMs,
        {
          arrive: r.arriveMs,
          wait: r.tStart === null ? null : r.tStart - r.tFrame,
          call: r.tStart === null ? null : r.tDetected - r.tStart,
          toJs: tJs - r.tDetected,
          core: tEvent - tJs,
        }
      );

      const snap = state.snapshot;
      const framingHint =
        snap.posture === 'ok'
          ? null
          : getFramingStatus(frame?.lm, session.def.camera.view, {
              floorPose: session.def.camera.phoneHeight === 'floor',
            }).hint;
      const next: ActiveView = {
        posture: snap.posture,
        phase: snap.phase,
        reps: snap.reps.total,
        partial: snap.reps.partial,
        pending: state.pending,
        heldSec: Math.floor(snap.hold.heldMs / 1000),
        message: state.message,
        framingHint,
      };
      // Re-render only when something visible changed (results arrive ~30 Hz).
      const key = JSON.stringify(next);
      if (key !== viewKeyRef.current) {
        viewKeyRef.current = key;
        setView(next);
      }
    },
    [src]
  );

  const onSessionConfig = useCallback((c: CameraSessionConfig) => {
    diag.log('camera-config', {
      fps: c.selectedFPS ?? null,
      binned: c.isBinned,
      pixelFormat: c.nativePixelFormat,
    });
  }, []);

  // MT-4/MT-6: once a second, read the frame-pipeline counters (they do not
  // depend on results reaching JS), log a GFE_PERF sample and any new
  // worklet errors.
  useEffect(() => {
    if (appPhase !== 'active') return;
    const id = setInterval(() => {
      const c = countersRef.current?.();
      if (!c) return;
      const perf = perfRef.current;
      if (!formatLoggedRef.current && c.format !== '') {
        formatLoggedRef.current = true;
        perf.setFormat(c.format);
        diag.log('analysis-format', { format: c.format });
      }
      if (c.errors > errorsLoggedRef.current) {
        diag.log('error', {
          where: 'frame-pipeline',
          count: c.errors,
          message: c.lastError,
        });
        errorsLoggedRef.current = c.errors;
      }
      const timings = parseTimings(nitroPoseExercises.drainTimings()).camera;
      perf.addTimings(timings);
      if (timings?.delegate && !delegateLoggedRef.current) {
        // GFE_DIAG (R10): the MediaPipe delegate that really runs, with the
        // phone's SoC (Build.SOC_MODEL, else Build.HARDWARE).
        delegateLoggedRef.current = true;
        diag.log('detector-delegate', {
          detector,
          delegate: timings.delegate,
          soc: safeDeviceInfo()?.hardware ?? null,
        });
      }
      if (timings?.fallback && !fallbackLoggedRef.current) {
        // GFE_DIAG: a GPU candidate runs on CPU on this phone (R08).
        fallbackLoggedRef.current = true;
        diag.log('gpu-fallback', { detector, reason: timings.fallback });
      }
      const sample = perf.flush(Date.now(), c);
      if (sample) {
        const full = { ...sample, errors: c.errors };
        logPerf(full);
        auto?.onSample?.(full);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [appPhase, detector, auto]);

  // Stats panel refresh.
  useEffect(() => {
    if (appPhase !== 'active') return;
    const id = setInterval(() => setStats(trackerRef.current.summary()), 1000);
    return () => clearInterval(id);
  }, [appPhase]);

  // R09: what this exercise can measure on this phone's pose source.
  const support = useMemo(() => sourceSupport(exercise, src), [exercise, src]);
  const notice = useMemo(() => sourceNotice(support, t), [support, t]);

  const start = useCallback(() => {
    if (support.status === 'blocked') return;
    diag.log('source-support', {
      exercise: exercise.id,
      source: src,
      status: support.status,
      missing: support.missing.join(','),
      rulesOff: support.disabledRules.map((r) => r.id).join(','),
    });
    sessionRef.current = new DemoSession(exercise, CUES, locale, {
      targetHoldMs: (exercise.defaults.holdSec ?? 30) * 1000,
      source: src,
    });
    trackerRef.current.reset();
    lastTRef.current = null;
    detectRef.current = null;
    viewKeyRef.current = '';
    perfRef.current = new PerfSampler('camera', undefined, detector);
    if (Platform.OS === 'android') perfRef.current.setPipeline(pipeline);
    formatLoggedRef.current = false;
    diag.log('session-start', { exercise: exercise.id, model: detector });
    setView(EMPTY_VIEW);
    setSummary(null);
    setFaults([]);
    setStats(null);
    setAppPhase('active');
  }, [exercise, locale, detector, src, support, pipeline]);

  const stop = useCallback(() => {
    const session = sessionRef.current;
    if (session) {
      diag.log('session-stop', {
        exercise: session.def.id,
        reps: session.summary().reps.total,
      });
      setSummary(session.summary());
      setFaults(session.faultList());
    }
    setStats(trackerRef.current.summary());
    sessionRef.current = null;
    setAppPhase('results');
  }, []);

  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (!auto || autoStartedRef.current || !ready || !hasPermission) return;
    autoStartedRef.current = true;
    start();
  }, [auto, ready, hasPermission, start]);
  useEffect(() => {
    if (!auto || appPhase !== 'active') return;
    const id = setTimeout(() => {
      const s = sessionRef.current?.summary() ?? null;
      stop();
      auto.onDone(s);
    }, auto.seconds * 1000);
    return () => clearTimeout(id);
  }, [auto, appPhase, stop]);

  const setupHint = useMemo(() => {
    const c = exercise.camera;
    return [
      t(c.view === 'side' ? 'camera.setupView.side' : 'camera.setupView.front'),
      t(
        c.phoneHeight === 'floor'
          ? 'camera.setupHeight.floor'
          : 'camera.setupHeight.waist',
        { distance: c.distanceM }
      ),
    ].join('. ');
  }, [exercise, t]);

  if (!hasPermission) {
    return (
      <View style={styles.container}>
        <Text style={styles.messageText}>{t('camera.permissionRequired')}</Text>
        <TouchableOpacity style={styles.button} onPress={requestPermission}>
          <Text style={styles.buttonText}>{t('camera.grantPermission')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.cancelButton} onPress={onBack}>
          <Text style={styles.stopButtonText}>{t('common.back')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!device) {
    return (
      <View style={styles.container}>
        <Text style={styles.messageText}>{t('camera.noDevice')}</Text>
        <TouchableOpacity style={styles.cancelButton} onPress={onBack}>
          <Text style={styles.stopButtonText}>{t('common.back')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isHold = exercise.mode === 'hold';
  // R17 (golden rule 6): the pre-start safety line, never skipped.
  const safetyLine = startSafety(exercise)?.[locale] ?? null;
  const message = view.message;
  const messageText =
    message === null
      ? null
      : message.kind === 'cue'
        ? message.text
        : t(message.key);

  return (
    <View style={styles.container}>
      <SkeletonCameraView
        device={device}
        isActive={appPhase === 'active'}
        cameraPosition={cameraPosition}
        postureOk={view.posture === 'ok'}
        onDetection={onDetection}
        onSessionConfig={onSessionConfig}
        countersRef={countersRef}
        pipeline={pipeline}
      />

      <View style={styles.overlay}>
        {appPhase !== 'results' && (
          <View style={styles.topButtons}>
            {appPhase === 'setup' ? (
              <Pressable
                accessibilityRole="button"
                onPress={onBack}
                style={styles.iconButton}
              >
                <Text style={styles.stopButtonText}>
                  {`‹ ${t('common.back')}`}
                </Text>
              </Pressable>
            ) : (
              <View />
            )}
            <TouchableOpacity
              style={styles.iconButton}
              onPress={() =>
                setCameraPosition((p) => (p === 'front' ? 'back' : 'front'))
              }
            >
              <Text style={styles.stopButtonText}>{t('camera.switch')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {appPhase === 'setup' && (
          <View style={styles.setupContainer}>
            <Text style={styles.titleText}>{exercise.name[locale]}</Text>
            <Text style={styles.subtitleText}>
              {ready ? setupHint : t('camera.loadingEngine')}
            </Text>
            {safetyLine && (
              <View
                accessibilityRole="alert"
                testID="start-safety"
                style={styles.safetyContainer}
              >
                <Text style={styles.safetyTitle}>
                  {t('exercise.safetyTitle')}
                </Text>
                <Text style={styles.safetyText}>{safetyLine}</Text>
              </View>
            )}
            {isBeta(exercise) && (
              <Text style={styles.subtitleText}>{t('exercise.betaNote')}</Text>
            )}
            <Text style={styles.subtitleText}>
              {t('camera.chooseExercise')}
            </Text>
            <ScrollView style={styles.pickerScroll}>
              <View style={styles.exercisePicker}>
                {APP_EXERCISES.map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    accessibilityState={{ selected: item.id === exercise.id }}
                    style={[
                      styles.exerciseChip,
                      item.id === exercise.id && styles.exerciseChipSelected,
                    ]}
                    onPress={() => setExercise(item)}
                  >
                    <Text style={styles.exerciseChipText}>
                      {item.name[locale]}
                      {isBeta(item) ? ` · ${t('exercise.beta')}` : ''}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
            {notice && <Text style={styles.subtitleText}>{notice.text}</Text>}
            <TouchableOpacity
              style={[
                styles.button,
                (!ready || notice?.blocked) && styles.buttonDisabled,
              ]}
              onPress={start}
              disabled={!ready || notice?.blocked === true}
            >
              <Text style={styles.buttonText}>
                {!ready
                  ? t('camera.loading')
                  : isHold
                    ? t('camera.startHold', {
                        sec: exercise.defaults.holdSec ?? 30,
                      })
                    : t('camera.start', { reps: exercise.defaults.reps ?? 10 })}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {appPhase === 'active' && (
          <>
            <View style={styles.repContainer}>
              <Text style={styles.repCount}>
                {isHold ? view.heldSec : view.reps}
              </Text>
              <Text style={styles.repLabel}>
                {isHold ? t('camera.holdLabel') : t('camera.reps')}
              </Text>
              {!isHold && (
                <Text style={styles.partialLabel}>
                  {t('camera.partialLive', { count: view.partial })}
                </Text>
              )}
              {!isHold && view.pending !== null && (
                <Text style={styles.partialLabel}>
                  {t('camera.pendingLive', { count: view.pending })}
                </Text>
              )}
            </View>

            {view.phase !== null && PHASE_KEYS[view.phase] && (
              <View style={styles.phaseContainer}>
                <View
                  style={[
                    styles.phaseIndicator,
                    view.phase === 'down' ? styles.phaseDown : styles.phaseUp,
                  ]}
                />
                <Text style={styles.phaseText}>
                  {t(PHASE_KEYS[view.phase]!)}
                </Text>
              </View>
            )}

            {view.posture !== 'ok' && (
              <View style={styles.positioningContainer}>
                <Text style={styles.positioningTitle}>
                  {t('camera.waitPosture')}
                </Text>
                {view.framingHint && (
                  <Text style={styles.subtitleText}>{t(view.framingHint)}</Text>
                )}
              </View>
            )}

            {messageText !== null && (
              <View
                style={[
                  styles.feedbackContainer,
                  message?.kind === 'cue' &&
                    message.severity === 'danger' &&
                    styles.feedbackDanger,
                ]}
              >
                <Text style={styles.feedbackText}>{messageText}</Text>
              </View>
            )}

            {settings.showStats && (
              <StatsPanel
                stats={stats}
                detectFps={detectFps}
                modelLabel={t(`detector.${detector}`)}
              />
            )}

            <TouchableOpacity style={styles.stopButton} onPress={stop}>
              <Text style={styles.stopButtonText}>{t('camera.stop')}</Text>
            </TouchableOpacity>
          </>
        )}

        {appPhase === 'results' && summary && (
          <ScrollView contentContainerStyle={styles.resultsContainer}>
            <Text style={styles.titleText}>{t('camera.sessionComplete')}</Text>
            <Text style={styles.subtitleText}>{exercise.name[locale]}</Text>
            {summary.mode === 'rep' ? (
              <>
                <Row label={t('camera.totalReps')} value={summary.reps.total} />
                <Row label={t('camera.validReps')} value={summary.reps.valid} />
                <Row
                  label={t('camera.partialReps')}
                  value={summary.reps.partial}
                />
                <Row
                  label={t('camera.rejectedReps')}
                  value={summary.reps.rejected}
                />
                <Row
                  label={t('camera.formScore')}
                  value={t('camera.scoreOutOf100', {
                    value: fmt(summary.avgFormScore),
                  })}
                />
                <Row
                  label={t('camera.avgRom')}
                  value={t('camera.percent', { value: fmt(summary.avgRomPct) })}
                />
                <Row
                  label={t('camera.avgRep')}
                  value={t('camera.seconds', {
                    value: fmt(
                      summary.avgRepMs === null
                        ? null
                        : summary.avgRepMs / 1000,
                      1
                    ),
                  })}
                />
                {summary.tempo && (
                  <Row
                    label={t('camera.tempo')}
                    value={t('camera.tempoValue', {
                      down: fmt(summary.tempo.downMs / 1000, 1),
                      bottom: fmt(summary.tempo.bottomMs / 1000, 1),
                      up: fmt(summary.tempo.upMs / 1000, 1),
                    })}
                  />
                )}
                {summary.fatigue && (
                  <Row
                    label={t('camera.fatigue')}
                    value={t(
                      summary.fatigue.likely ? 'camera.yes' : 'camera.no'
                    )}
                  />
                )}
              </>
            ) : (
              summary.hold && (
                <>
                  <Row
                    label={t('camera.heldTime')}
                    value={t('camera.seconds', {
                      value: fmt(summary.hold.heldMs / 1000, 1),
                    })}
                  />
                  <Row label={t('camera.breaks')} value={summary.hold.breaks} />
                  <Row
                    label={t('camera.stability')}
                    value={t('camera.scoreOutOf100', {
                      value: fmt(summary.hold.stability),
                    })}
                  />
                </>
              )
            )}

            <View style={styles.violationsContainer}>
              <Text style={styles.violationsTitle}>
                {t('camera.formIssues')}
              </Text>
              {faults.length === 0 ? (
                <Text style={styles.violationText}>{t('camera.noFaults')}</Text>
              ) : (
                faults.map((f) => (
                  <Text key={f.ruleId} style={styles.violationText}>
                    {`• ${t('camera.faultCount', { cue: f.cue, count: f.count })}`}
                  </Text>
                ))
              )}
            </View>

            {settings.showStats && (
              <StatsPanel
                stats={stats}
                detectFps={detectFps}
                modelLabel={t(`detector.${detector}`)}
              />
            )}

            <TouchableOpacity
              style={styles.button}
              onPress={() => setAppPhase('setup')}
            >
              <Text style={styles.buttonText}>{t('camera.anotherSet')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelButton} onPress={onBack}>
              <Text style={styles.stopButtonText}>{t('common.back')}</Text>
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.resultRow}>
      <Text style={styles.resultLabel}>{label}</Text>
      <Text style={styles.resultValue}>{value}</Text>
    </View>
  );
}

function StatsPanel({
  stats,
  detectFps,
  modelLabel,
}: {
  stats: LatencySummary | null;
  detectFps: number | null;
  modelLabel: string;
}) {
  const { t } = useI18n();
  return (
    <View style={styles.statsPanel}>
      <Text style={styles.statsTitle}>{t('stats.title')}</Text>
      <Text style={styles.statsText}>
        {t('stats.model', { value: modelLabel })}
      </Text>
      <Text style={styles.statsText}>
        {t('stats.latency', {
          avg: fmt(stats?.totalAvgMs),
          p95: fmt(stats?.totalP95Ms),
        })}
      </Text>
      <Text style={styles.statsText}>
        {t('stats.parts', {
          inference: fmt(stats?.inferenceAvgMs),
          hop: fmt(stats?.hopAvgMs),
          core: fmt(stats?.coreAvgMs, 1),
        })}
      </Text>
      <Text style={styles.statsText}>
        {t('stats.fps', {
          core: fmt(stats?.processedFps, 1),
          detect: fmt(detectFps, 1),
        })}
      </Text>
      <Text style={styles.statsText}>
        {t('stats.rep', {
          value: fmt(stats?.repP95Ms),
          count: stats?.repEvents ?? 0,
        })}
      </Text>
      <Text style={styles.statsText}>
        {t('stats.sensor', { value: fmt(stats?.sensorP95Ms) })}
      </Text>
    </View>
  );
}
