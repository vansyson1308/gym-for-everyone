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
  type SetResult,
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
import { SheetInPage } from '../components/Sheet';
import { StartSafety } from '../components/StartSafety';
import { Stepper } from '../components/Stepper';
import { REFERENCES } from '../lib/content';
import { saveDraft } from '../lib/draft';
import { clock, useI18n } from '../lib/i18n';
import { localData } from '../lib/localData';
import { POSE_ASPECT, poseBox, startPose } from '../lib/poses';
import { useReducedMotion } from '../lib/stage';
import { settle } from '../lib/touch';
import { voice } from '../lib/voice';
import { keepAwake } from '../lib/wakeLock';

export function Manual({
  def,
  plan: asked,
  onExit,
  onAgain,
}: {
  def: ExerciseDef;
  plan: WorkoutPlan;
  onExit: () => void;
  onAgain: () => void;
}) {
  const { t, locale } = useI18n();
  // The plan it started with: what changes for the next workout (pain
  // reported here, too) does not begin this one again.
  const [plan] = useState(asked);
  const run = useRef<Workout | null>(null);
  const id = useRef(workoutId(Date.now(), def.id));
  const [w, setW] = useState<WorkoutState | null>(null);
  const [now, setNow] = useState(0);
  const target = plan.reps ?? plan.holdSec ?? 10;
  /**
   * Typing in the number of the set that just ended. `end`: the person is
   * stopping here, and what this set already has still counts.
   */
  const [asking, setAsking] = useState<{
    value: number;
    ms: number;
    end: boolean;
  } | null>(null);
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
    const r = new Workout(def, plan, 'manual');
    run.current = r;
    localData.begin(id.current);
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
  const efforts = w?.efforts.join() ?? '';
  useEffect(() => {
    const s = run.current?.state();
    if (s && s.results.length > 0 && s.step !== 'summary')
      saveDraft(id.current, def, s.plan, s.results, s.efforts);
  }, [results, efforts, def]);
  // Every change of screen: a second tap was meant for the one before.
  const paused = w?.pause ?? null;
  const phase = `${w?.step}-${!!asking}-${paused ? paused.resuming === null : ''}`;
  useEffect(settle, [phase]);

  if (!w) return null;
  const setNo = Math.min(w.setIndex + 1, w.plan.sets);
  const label = fillSlots(t('setOf'), {
    n: String(setNo),
    m: String(w.plan.sets),
  });
  const setMs =
    w.step === 'set' && run.current ? run.current.setElapsed(now) : 0;
  const unit = def.mode === 'hold' ? t('unit.s') : t('unit.times');
  const mode = def.mode === 'hold' ? 'hold' : 'rep';
  const worked = (rs: readonly SetResult[]) =>
    rs.some((r) => r.counted > 0 || (r.heldMs ?? 0) > 0);
  const ask = (ending: boolean) =>
    setAsking({
      // Stopping early: nobody knows the number, so none is suggested.
      value: mode === 'hold' ? Math.round(setMs / 1000) : ending ? 0 : target,
      ms: setMs,
      end: ending,
    });
  /** Ends here with what was done, `current` included; with nothing, leaves. */
  const endWith = (current?: SetResult) => {
    const own = current && worked([current]) ? current : undefined;
    if (own || worked(w.results)) act((r, at) => r.endNow(at, 'early', own))();
    else {
      localData.close(id.current);
      onExit();
    }
  };
  const end = () => (w.step === 'set' ? ask(true) : endWith());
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
        <SheetInPage
          label={t(mode === 'hold' ? 'manual.askHold' : 'manual.askReps')}
          testId="manual-ask"
        >
          <h2>{t(mode === 'hold' ? 'manual.askHold' : 'manual.askReps')}</h2>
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
              const r = run.current;
              const done = manualResult(mode, asking.value, asking.ms, {
                ms: r?.pausedMs ?? 0,
                stretchMs: r?.longestStretch(performance.now()) ?? Infinity,
              });
              setAsking(null);
              if (asking.end) endWith(done);
              else act((r, at) => r.finishSet(at, done))();
            }}
            data-testid="manual-save"
          >
            {t('manual.save')}
          </button>
          <button
            type="button"
            className="big"
            onClick={() => setAsking(null)}
            data-testid="manual-back"
          >
            {t('pause.resume')}
          </button>
        </SheetInPage>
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
              onClick={() => ask(false)}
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
        <SheetInPage
          key={s.end}
          label={t('workout.summary')}
          testId="workout-summary"
          className="wide"
          data={{ end: s.end }}
        >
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
                onClick={() => {
                  localData.close(id.current);
                  onAgain();
                }}
                data-testid="again"
              >
                {t('workout.again')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                localData.close(id.current);
                onExit();
              }}
              data-testid="change"
            >
              {t('workout.close')}
            </button>
          </div>
        </SheetInPage>
      ) : (
        <>
          <StartSafety id={def.id} />
          {body}
        </>
      )}
      {w.pause &&
        !asking &&
        (w.pause.resuming === null ? (
          <PauseSheet
            reason={w.pause.reason}
            done={null}
            modal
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
          modal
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
