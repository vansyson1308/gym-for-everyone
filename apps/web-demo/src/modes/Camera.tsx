/**
 * "Tập thử": the browser camera through MediaPipe (same model as the app).
 * Flow (docs/DESIGN.md §4): pre-check → hold the start pose → cue → arm()
 * → count → summary → rest. Frames stay in memory; nothing is stored or sent.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PoseFrame } from '@gfe/core';
import { precheck, type PrecheckItem, type SessionState } from '@gfe/session';
import {
  EXERCISES,
  EXERCISE_IDS,
  SESSION_CONTENT,
  type ExerciseId,
} from '../lib/content';
import { createDetector, sampleLuma, type Detector } from '../lib/detector';
import { useI18n } from '../lib/i18n';
import { LUMA_MIN } from '../lib/light';
import { Runner } from '../lib/runner';
import { Skeleton } from '../components/Skeleton';
import { StatusIcon } from '../components/StatusIcon';
import { SupportBadge, WorkoutPanel } from '../components/WorkoutPanel';

declare global {
  interface Window {
    /** Detection loop counters for the automated tests (fps report). */
    __gfeCameraStats?: {
      detections: number;
      withPerson: number;
      delegate: string;
    };
  }
}

type Phase =
  | 'idle'
  | 'loading'
  | 'precheck'
  | 'holdStart'
  | 'cue'
  | 'counting'
  | 'summary'
  | 'error';

/** The start pose must hold this long before the cue, ms. */
const HOLD_START_MS = 1000;
const CUE_MS = 900;

export function PrecheckList({ items }: { items: PrecheckItem[] }) {
  const { t } = useI18n();
  return (
    <section className="precheck" data-testid="precheck">
      <h3>{t('precheck')}</h3>
      <ul>
        {items.map((i) => (
          <li
            key={i.id}
            className={i.ok === false ? 'attention' : i.ok ? 'ok' : 'muted'}
          >
            <StatusIcon
              tone={i.ok === false ? 'attention' : i.ok ? 'ok' : 'muted'}
              size={26}
            />
            <div>
              <div className="pcLabel">{i.label}</div>
              {i.fix && <div className="pcFix">{i.fix}</div>}
            </div>
          </li>
        ))}
      </ul>
      <p className="note">{t('precheck.note')}</p>
    </section>
  );
}

export function Camera() {
  const { t, locale } = useI18n();
  const [exercise, setExercise] = useState<ExerciseId>('squat');
  const [height, setHeight] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [delegate, setDelegate] = useState<string | null>(null);
  const [state, setState] = useState<SessionState | null>(null);
  const [frame, setFrame] = useState<PoseFrame | null>(null);
  const [postureOk, setPostureOk] = useState(false);
  const [items, setItems] = useState<PrecheckItem[]>([]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const lumaCanvas = useRef<HTMLCanvasElement | null>(null);
  const detectorRef = useRef<Detector | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runnerRef = useRef<Runner | null>(null);
  const phaseRef = useRef<Phase>('idle');
  const holdSinceRef = useRef<number | null>(null);
  const lumaRef = useRef<{ t: number; v: number } | null>(null);
  const stopRef = useRef(false);

  const go = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  const newRunner = useCallback(() => {
    const cm = Number(height);
    runnerRef.current = new Runner({
      def: EXERCISES[exercise]!,
      locale,
      armed: false,
      heightCm: cm >= 100 && cm <= 230 ? cm : null,
    });
  }, [exercise, height, locale]);

  const stop = useCallback(() => {
    stopRef.current = true;
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    detectorRef.current?.close();
    detectorRef.current = null;
    go('idle');
  }, [go]);

  useEffect(() => () => stop(), [stop]);

  const loop = useCallback(() => {
    const video = videoRef.current;
    const det = detectorRef.current;
    if (stopRef.current || !video || !det) return;
    const now = performance.now();
    if (video.readyState >= 2) {
      const f = det.detect(video, now);
      const stats = window.__gfeCameraStats;
      if (stats) {
        stats.detections++;
        if (f) stats.withPerson++;
      }
      const r = runnerRef.current!;
      const p = phaseRef.current;
      if (!lumaRef.current || now - lumaRef.current.t > 500) {
        lumaCanvas.current ??= document.createElement('canvas');
        lumaRef.current = { t: now, v: sampleLuma(video, lumaCanvas.current) };
      }
      if (p !== 'summary') {
        const step = r.feed(f, now);
        setState(step.state);
        setPostureOk(step.snapshot.posture === 'ok');
        if (p === 'precheck' || p === 'holdStart') {
          setItems(
            precheck(
              {
                def: r.def,
                landmarks: f?.lm ?? null,
                luma: lumaRef.current?.v ?? null,
                lumaMin: LUMA_MIN,
                snapshot: step.snapshot,
              },
              SESSION_CONTENT.precheck,
              locale
            )
          );
        }
        if (p === 'holdStart') {
          if (
            step.snapshot.posture === 'ok' &&
            step.snapshot.viewMismatch === null
          ) {
            holdSinceRef.current ??= now;
            if (now - holdSinceRef.current >= HOLD_START_MS) {
              go('cue');
              setTimeout(() => {
                if (phaseRef.current !== 'cue') return;
                r.arm(performance.now());
                go('counting');
              }, CUE_MS);
            }
          } else {
            holdSinceRef.current = null;
          }
        }
        if (p === 'counting') {
          const s = step.state;
          const reached =
            (s.reps.target !== null && s.reps.left === 0) ||
            step.events.some((e) => e.type === 'HOLD_TARGET');
          if (reached) {
            setTimeout(() => {
              if (phaseRef.current !== 'counting') return;
              setState(r.session.finish(performance.now()));
              go('summary');
            }, 1200);
          }
        }
      } else {
        setState(r.session.tick(now));
      }
      setFrame(f);
    }
    const v = videoRef.current as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
    };
    if (v?.requestVideoFrameCallback) v.requestVideoFrameCallback(loop);
    else requestAnimationFrame(loop);
  }, [go, locale]);

  const start = useCallback(async () => {
    setError(null);
    stopRef.current = false;
    go('loading');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      const det = await createDetector('GPU');
      detectorRef.current = det;
      setDelegate(det.delegate);
      window.__gfeCameraStats = {
        detections: 0,
        withPerson: 0,
        delegate: det.delegate,
      };
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      newRunner();
      go('precheck');
      loop();
    } catch (e) {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      setError(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? t('camera.denied')
          : `${t('camera.denied')} (${String(e)})`
      );
      go('error');
    }
  }, [go, loop, newRunner, t]);

  const active = phase !== 'idle' && phase !== 'error';
  const def = EXERCISES[exercise]!;
  const video = videoRef.current;
  return (
    <div className="workout" data-testid="camera" data-phase={phase}>
      {!active && <p className="note">{t('camera.intro')}</p>}
      <div className="toolbar">
        {!active && (
          <label>
            {t('camera.exercise')}{' '}
            <select
              value={exercise}
              disabled={active}
              onChange={(e) => setExercise(e.target.value as ExerciseId)}
            >
              {EXERCISE_IDS.map((id) => (
                <option key={id} value={id}>
                  {EXERCISES[id]!.name[locale]}
                </option>
              ))}
            </select>
          </label>
        )}
        {!active && def.mode === 'rep' && (
          <label>
            {t('camera.height')}{' '}
            <input
              type="number"
              inputMode="numeric"
              min={100}
              max={230}
              value={height}
              disabled={active}
              onChange={(e) => setHeight(e.target.value)}
              className="num"
            />
          </label>
        )}
        {active && <span className="badge info">{def.name[locale]}</span>}
        {!active ? (
          <button
            type="button"
            className="primary"
            onClick={() => {
              start().catch(() => undefined);
            }}
            data-testid="camera-start"
          >
            {t('camera.start')}
          </button>
        ) : (
          <button type="button" onClick={stop}>
            {t('camera.stop')}
          </button>
        )}
        {delegate && (
          <span className="badge info" data-testid="delegate">
            {t('delegate')}: {delegate}
          </span>
        )}
      </div>
      {phase === 'loading' && (
        <p className="message coach">{t('camera.loading')}</p>
      )}
      {error && (
        <p className="message attention" data-testid="camera-error">
          {error}
        </p>
      )}
      <div className="workoutBody" hidden={!active}>
        <div className="stage camera">
          <video ref={videoRef} muted playsInline className="mirror" />
          <Skeleton
            landmarks={frame?.lm ?? null}
            aspect={
              video && video.videoWidth
                ? video.videoWidth / video.videoHeight
                : 16 / 9
            }
            ok={postureOk}
            mirrored
            overlay
            minVis={def.postureGate.minVisibility}
          />
          {phase === 'cue' && <div className="cue">{t('camera.cue')}</div>}
          {state && active && (
            <div className="stageBadge">
              <SupportBadge state={state} />
            </div>
          )}
        </div>
        <div className="panel">
          {(phase === 'precheck' || phase === 'holdStart') && (
            <>
              <PrecheckList items={items} />
              {phase === 'precheck' ? (
                <button
                  type="button"
                  className="primary big"
                  onClick={() => {
                    holdSinceRef.current = null;
                    go('holdStart');
                  }}
                >
                  {t('camera.go')}
                </button>
              ) : (
                <p className="message coach">{t('camera.hold')}</p>
              )}
            </>
          )}
          {(phase === 'counting' || phase === 'summary' || phase === 'cue') &&
            state && (
              <>
                <WorkoutPanel state={state} />
                {phase === 'counting' && (
                  <button
                    type="button"
                    onClick={() => {
                      setState(
                        runnerRef.current!.session.finish(performance.now())
                      );
                      go('summary');
                    }}
                  >
                    {t('camera.finish')}
                  </button>
                )}
                {phase === 'summary' && (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      newRunner();
                      go('precheck');
                    }}
                  >
                    {t('camera.again')}
                  </button>
                )}
              </>
            )}
        </div>
      </div>
    </div>
  );
}
