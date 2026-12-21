/** "Chấm video của bạn": a local video, scored entirely in the browser. */
import { useRef, useState } from 'react';
import type { PoseFrame } from '@gfe/core';
import type { SessionState } from '@gfe/session';
import {
  EXERCISES,
  EXERCISE_IDS,
  isBetaExercise,
  type ExerciseId,
} from '../lib/content';
import { delegateWithoutBench, webglRenderer } from '../lib/delegate';
import { createDetector, type Detector } from '../lib/detector';
import { useI18n } from '../lib/i18n';
import { scoreVideo, type VideoResult } from '../lib/videoScore';
import { Skeleton } from '../components/Skeleton';
import { StatusIcon } from '../components/StatusIcon';
import { WorkoutPanel } from '../components/WorkoutPanel';
import { KneeReport } from '../components/KneeReport';

declare global {
  interface Window {
    /** Last result, for the automated tests (joint numbers only). */
    __gfeVideoResult?: Omit<VideoResult, 'state'> & {
      reps: number;
      validReps: number;
      heldMs: number | null;
      repScores: number[];
      mainCorrection: string | null;
      delegate: string;
    };
  }
}

/**
 * URL parameters for automated measurement (R12 part D): the exercise, the
 * delegate (CPU in headless browsers without a GPU) and the sampling rate
 * (the clip's own frame rate).
 */
export type VideoParams = {
  exercise?: string;
  delegate?: 'GPU' | 'CPU';
  fps?: number;
};

export function VideoScore({ params = {} }: { params?: VideoParams }) {
  const { t, locale } = useI18n();
  const [exercise, setExercise] = useState<ExerciseId>(
    (EXERCISE_IDS as readonly string[]).includes(params.exercise ?? '')
      ? (params.exercise as ExerciseId)
      : 'squat'
  );
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [state, setState] = useState<SessionState | null>(null);
  const [frame, setFrame] = useState<PoseFrame | null>(null);
  const [ok, setOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VideoResult | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const detRef = useRef<Detector | null>(null);
  const abort = useRef({ aborted: false });

  const onFile = async (file: File | undefined) => {
    if (!file || busy) return;
    setError(null);
    setResult(null);
    setBusy(true);
    abort.current = { aborted: false };
    const url = URL.createObjectURL(file);
    try {
      const video = videoRef.current!;
      video.src = url;
      video.muted = true;
      // A fresh detector per video: VIDEO mode needs increasing timestamps.
      detRef.current?.close();
      detRef.current = await createDetector(
        params.delegate ?? delegateWithoutBench(webglRenderer())
      );
      const r = await scoreVideo({
        video,
        detector: detRef.current,
        def: EXERCISES[exercise]!,
        locale,
        signal: abort.current,
        ...(params.fps ? { fps: params.fps } : {}),
        onProgress: (p) => {
          setProgress(p.durationMs ? p.t / p.durationMs : 0);
          setState(p.state);
          setFrame(p.frame);
          setOk(p.postureOk);
        },
      });
      setResult(r);
      setState(r.state);
      const s = r.state.summary!;
      window.__gfeVideoResult = {
        frames: r.frames,
        framesWithPerson: r.framesWithPerson,
        meanLuma: r.meanLuma,
        meanKeyVisibility: r.meanKeyVisibility,
        landmarks: r.landmarks,
        knee: r.knee,
        wallMs: r.wallMs,
        reps: s.confirmedReps,
        validReps: s.validReps,
        heldMs: s.heldMs,
        repScores: r.state.repHistory.map((x) => x.score),
        mainCorrection: s.mainCorrection,
        delegate: detRef.current.delegate,
      };
    } catch (e) {
      setError(String(e));
    } finally {
      URL.revokeObjectURL(url);
      setBusy(false);
    }
  };

  const def = EXERCISES[exercise]!;
  return (
    <div
      className="workout"
      data-testid="video"
      data-busy={busy ? '1' : '0'}
      data-done={result ? '1' : '0'}
    >
      <p className="note">{t('video.intro')}</p>
      <div className="toolbar">
        <label>
          {t('camera.exercise')}{' '}
          <select
            value={exercise}
            disabled={busy}
            onChange={(e) => setExercise(e.target.value as ExerciseId)}
          >
            {EXERCISE_IDS.map((id) => (
              <option key={id} value={id}>
                {EXERCISES[id]!.name[locale]}
                {isBetaExercise(id) ? ` (${t('exercise.beta')})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="filePick">
          <span className="button primary">{t('video.pick')}</span>
          <input
            type="file"
            accept="video/*"
            disabled={busy}
            data-testid="video-file"
            onChange={(e) => {
              onFile(e.target.files?.[0]).catch(() => undefined);
            }}
          />
        </label>
        {busy && (
          <span className="badge info">
            {t('video.processing')} {Math.round(progress * 100)}%
          </span>
        )}
        {detRef.current && (
          <span className="badge info">
            {t('delegate')}: {detRef.current.delegate}
          </span>
        )}
      </div>
      {error && <p className="message attention">{error}</p>}
      <video ref={videoRef} className="hiddenVideo" muted playsInline />
      {(busy || result) && (
        <div className="workoutBody">
          <div className="stage">
            <Skeleton
              landmarks={frame?.lm ?? null}
              aspect={frame ? frame.width / frame.height : 16 / 9}
              ok={ok}
              minVis={def.postureGate.minVisibility}
            />
          </div>
          {state && <WorkoutPanel state={state} />}
        </div>
      )}
      {result?.knee && <KneeReport report={result.knee} exercise={exercise} />}
      {result && result.framesWithPerson === 0 && (
        <p className="message attention" data-testid="video-none">
          <StatusIcon tone="attention" /> {t('video.none')}
        </p>
      )}
    </div>
  );
}
