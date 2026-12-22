/**
 * "Tập không camera" (R21, ADR-0034): the same workout (sets, rest, pause,
 * how it felt, suggestion, history) with the person counting. The number is
 * typed in after each set and is never shown as measured by the app.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExerciseDef } from '@gfe/core';
import {
  fillSlots,
  manualResult,
  Workout,
  workoutId,
  type FlowCue,
  type WorkoutPlan,
  type WorkoutState,
} from '@gfe/session';
import {
  AfterWorkout,
  DiscomfortCard,
  PauseSheet,
  RestSheet,
} from '../components/FlowSheets';
import { ReferenceFigure } from '../components/MovementPlayer';
import { AvatarCanvas } from '../components/AvatarCanvas';
import { StartSafety } from '../components/StartSafety';
import { Stepper } from '../components/Stepper';
import { REFERENCES } from '../lib/content';
import { saveDraft } from '../lib/draft';
import { clock, useI18n } from '../lib/i18n';
import { localData } from '../lib/localData';
import { POSE_ASPECT, poseBox, startPose } from '../lib/poses';
import { useReducedMotion } from '../lib/stage';
import { voice } from '../lib/voice';
import { keepAwake } from '../lib/wakeLock';

export function Manual({
  def,
  plan,
  onExit,
  onAgain,
}: {
  def: ExerciseDef;
  plan: WorkoutPlan;
  onExit: () => void;
  onAgain: () => void;
}) {
  const { t, locale } = useI18n();
  const run = useRef<Workout | null>(null);
  const id = useRef(workoutId(Date.now(), def.id));
  const [w, setW] = useState<WorkoutState | null>(null);
  const [now, setNow] = useState(0);
  const target = plan.reps ?? plan.holdSec ?? 10;
  /** Typing in the number of the set that just ended. */
  const [asking, setAsking] = useState<{ value: number; ms: number } | null>(
    null
  );
  const reduced = useReducedMotion();

  const say = useCallback((cues: FlowCue[]) => {
    for (const c of cues) voice.flow(c, performance.now());
  }, []);
  const refresh = useCallback(() => {
    if (run.current) setW(run.current.state());
    setNow(performance.now());
  }, []);
  const act = (f: (r: Workout, at: number) => FlowCue[] | void) => () => {
    const r = run.current;
    if (!r) return;
    say(f(r, performance.now()) ?? []);
    refresh();
  };

  useEffect(() => {
    const r = new Workout(def, plan);
    run.current = r;
    keepAwake(true);
    const t0 = performance.now();
    r.next(t0); // setup → precheck: nothing to check without a camera
    say(r.next(t0)); // → 3-2-1
    refresh();
    const timer = setInterval(() => {
      // Nobody is watched here: the next set always waits for a tap.
      say(r.tick(performance.now(), { attended: false }));
      refresh();
    }, 100);
    return () => {
      clearInterval(timer);
      keepAwake(false);
      run.current = null;
    };
  }, [def, plan, say, refresh]);

  // What is done so far survives a call, a reload or a closed tab.
  const results = w?.results.length ?? 0;
  useEffect(() => {
    const s = run.current?.state();
    if (s && s.results.length > 0 && s.step !== 'summary')
      saveDraft(id.current, def, s.plan, s.results, s.efforts);
  }, [results, def]);

  if (!w) return null;
  const setNo = Math.min(w.setIndex + 1, w.plan.sets);
  const label = fillSlots(t('setOf'), {
    n: String(setNo),
    m: String(w.plan.sets),
  });
  const setMs =
    w.step === 'set' && run.current
      ? now - run.current.stepStart() - run.current.pausedMs
      : 0;
  const unit = def.mode === 'hold' ? t('unit.s') : t('unit.times');
  const end = () => {
    if (w.results.some((r) => r.counted > 0 || (r.heldMs ?? 0) > 0))
      act((r, at) => r.endNow(at, 'early'))();
    else onExit();
  };
  const hurt = () => {
    voice.stopAll();
    act((r, at) => r.endNow(at, 'discomfort'))();
    setAsking(null);
  };

  const m = REFERENCES[def.id];
  const loop = m && !reduced && w.step === 'set' && !w.pause && !asking;
  const body = (
    <>
      <div className="manualHead">
        <div>
          <strong>{def.name[locale]}</strong>
          <div className="muted">{label}</div>
        </div>
        <span className="badge info" data-testid="manual-badge">
          {t('manual.badge')}
        </span>
      </div>
      {m ? (
        <ReferenceFigure
          movement={m}
          t={loop ? now % m.durationMs : 0}
          className="manualFigure"
        />
      ) : (
        <AvatarCanvas
          landmarks={startPose(def.id)}
          aspect={POSE_ASPECT}
          box={poseBox(startPose(def.id))}
          smooth={false}
          className="manualFigure"
          label={def.name[locale]}
        />
      )}
      {w.step === 'countdown' ? (
        <div className="manualCount" data-testid="countdown">
          {w.countdown}
        </div>
      ) : asking ? (
        <section className="wsSheet" data-testid="manual-ask">
          <h2>
            {t(def.mode === 'hold' ? 'manual.askHold' : 'manual.askReps')}
          </h2>
          <Stepper
            label={unit}
            value={asking.value}
            min={0}
            max={def.mode === 'hold' ? 600 : 100}
            onChange={(v) => setAsking({ ...asking, value: v })}
            testId="manual-value"
          />
          <button
            type="button"
            className="primary big"
            onClick={() => {
              const a = asking;
              setAsking(null);
              act((r, at) =>
                r.finishSet(
                  at,
                  manualResult(
                    def.mode === 'hold' ? 'hold' : 'rep',
                    a.value,
                    a.ms
                  )
                )
              )();
            }}
            data-testid="manual-save"
          >
            {t('manual.save')}
          </button>
        </section>
      ) : (
        w.step === 'set' && (
          <>
            <p className="manualTarget" data-testid="manual-target">
              {fillSlots(t('manual.target'), { n: String(target), unit })}
            </p>
            <p className="manualClock">{clock(setMs)}</p>
            <button
              type="button"
              className="primary big"
              onClick={() =>
                setAsking({
                  value:
                    def.mode === 'hold' ? Math.round(setMs / 1000) : target,
                  ms: setMs,
                })
              }
              data-testid="finish-set"
            >
              {t('set.finish')}
            </button>
          </>
        )
      )}
      {(w.step === 'set' || w.step === 'countdown') && !asking && (
        <div className="row">
          <button
            type="button"
            onClick={act((r, at) => r.pause(at))}
            data-testid="pause-button"
          >
            {t('pause.button')}
          </button>
          <button type="button" onClick={end} data-testid="stop">
            {t('flow.end')}
          </button>
        </div>
      )}
    </>
  );

  const s = w.summary;
  return (
    <div className="page train manual" data-testid="manual" data-step={w.step}>
      {s ? (
        <section className="wsSheet wide" data-testid="workout-summary">
          {s.end === 'discomfort' && <DiscomfortCard />}
          <h2>{t('workout.summary')}</h2>
          <p>
            <span className="badge info" data-testid="manual-badge">
              {t('manual.badge')}
            </span>
          </p>
          <dl>
            {w.results.map((r, i) => (
              <div key={i} className="dlRow">
                <dt>
                  {fillSlots(t('setOf'), {
                    n: String(i + 1),
                    m: String(w.plan.sets),
                  })}
                </dt>
                <dd data-testid="manual-set">
                  {r.heldMs !== null ? Math.round(r.heldMs / 1000) : r.counted}{' '}
                  {unit}
                </dd>
              </div>
            ))}
          </dl>
          <AfterWorkout
            w={w}
            s={s}
            exercise={def.id}
            id={id.current}
            onRate={(i, e) => act((r) => r.rate(i, e))()}
            onDiscomfort={hurt}
          />
          <div className="row">
            {s.end !== 'discomfort' && (
              <button
                type="button"
                className="primary"
                onClick={onAgain}
                data-testid="again"
              >
                {t('workout.again')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                localData.draft.clear();
                onExit();
              }}
              data-testid="change"
            >
              {t('workout.close')}
            </button>
          </div>
        </section>
      ) : (
        <>
          <StartSafety id={def.id} />
          {body}
        </>
      )}
      {w.pause &&
        (w.pause.resuming === null ? (
          <PauseSheet
            reason={w.pause.reason}
            done={null}
            onResume={act((r, at) => r.resume(at))}
            onEnd={end}
            onDiscomfort={hurt}
          />
        ) : (
          <div className="wsOverlay center">
            <div className="countdown" data-testid="countdown">
              {w.pause.resuming}
            </div>
          </div>
        ))}
      {w.step === 'rest' && (
        <RestSheet
          w={w}
          onReady={act((r, at) => r.skip(at))}
          onMore={act((r, at) => r.extendRest(at))}
          onRate={(i, e) => act((r) => r.rate(i, e))()}
          onEnd={end}
          onDiscomfort={hurt}
        />
      )}
    </div>
  );
}
