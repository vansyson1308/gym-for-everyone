/**
 * The lesson before a set (R21, ADR-0032): what the movement is for, the
 * reference movement from four sides, a stance that fits, the muscles that
 * usually take part, what the camera can and cannot see, and when to stop.
 * Claims come from content/evidence with their basis; the movement is an
 * illustration until a coach has reviewed it, and says so.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  defaultStance,
  phaseAt,
  solvePose,
  type EvidenceClaim,
  type ReferenceMovement,
  type Stance,
  type StanceWidth,
} from '@gfe/core';
import { commentScope, fillSlots } from '@gfe/session';
import { ScopeList } from '../components/FlowSheets';
import { MuscleMap, MuscleNote } from '../components/Muscles';
import {
  ReferenceFigure,
  VIEWS,
  type ViewId,
} from '../components/MovementPlayer';
import { StartSafety } from '../components/StartSafety';
import { StatusIcon } from '../components/StatusIcon';
import {
  EVIDENCE,
  EXERCISES,
  LESSONS,
  REFERENCES,
  SESSION_CONTENT,
} from '../lib/content';
import { useI18n, type MessageKey } from '../lib/i18n';
import { drawnMuscles, muscleName } from '../lib/muscles';
import { useReducedMotion } from '../lib/stage';

const SPEEDS = [0.25, 0.5, 1] as const;
const WIDTHS: readonly StanceWidth[] = ['narrow', 'middle', 'wide'];

/** Both feet from above, at the chosen width and toe angle. */
function FeetFromAbove({
  m,
  stance,
}: {
  m: ReferenceMovement;
  stance: Stance;
}) {
  const { t } = useI18n();
  const p = solvePose(m, 0, 0, stance);
  // Metres of the figure → drawing units; toes point up, as when the
  // person looks down at their own feet.
  const X = (x: number) => 50 + x * 170;
  const Y = (z: number) => 32 - z * 170;
  const s = m.skeleton.halfShoulder;
  return (
    <svg
      viewBox="0 0 100 46"
      className="feetTop"
      role="img"
      aria-label={t('lesson.feet.top')}
      data-testid="feet-top"
    >
      {[-s, s].map((x) => (
        <line
          key={x}
          x1={X(x)}
          x2={X(x)}
          y1="3"
          y2="43"
          className="shoulderLine"
        />
      ))}
      {([0, 1] as const).map((i) => {
        const [hx, hy] = [X(p.heel[i].x), Y(p.heel[i].z)];
        const [tx, ty] = [X(p.toe[i].x), Y(p.toe[i].z)];
        const turn = (Math.atan2(tx - hx, hy - ty) * 180) / Math.PI;
        const len = Math.hypot(tx - hx, ty - hy);
        // A sole: narrow at the heel, wide at the ball of the foot.
        return (
          <path
            key={i}
            className="footShape"
            transform={`translate(${hx} ${hy}) rotate(${turn})`}
            d={`M-2.6 0 C-2.8 ${-0.4 * len} -4.6 ${-0.55 * len} -4.4 ${-0.8 * len} C-4 ${-1.12 * len} 4 ${-1.12 * len} 4.4 ${-0.8 * len} C4.6 ${-0.55 * len} 2.8 ${-0.4 * len} 2.6 0 A2.6 2.6 0 0 1 -2.6 0 Z`}
          />
        );
      })}
    </svg>
  );
}

function Player({ m, stance }: { m: ReferenceMovement; stance: Stance }) {
  const { t, locale } = useI18n();
  const reduced = useReducedMotion();
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(0.5);
  const [view, setView] = useState<ViewId>('side');
  const [muscles, setMuscles] = useState(false);
  // It moves by itself unless the person asked for less motion.
  useEffect(() => setPlaying(!reduced), [reduced]);
  const at = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      // A tab in the background comes back where it was, not further on.
      at.current =
        (at.current + Math.min(100, now - last) * speed) % m.durationMs;
      last = now;
      setTime(at.current);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, m]);
  const jump = (ms: number) => {
    setPlaying(false);
    at.current = ms;
    setTime(ms);
  };
  const phase = phaseAt(m, time);
  return (
    <section
      className="player"
      data-testid="player"
      data-t={Math.round(time)}
      data-phase={phase.id}
      data-view={view}
      data-playing={playing ? 'true' : 'false'}
    >
      <ReferenceFigure
        movement={m}
        t={time}
        view={view}
        stance={stance}
        muscles={muscles}
      />
      <div className="seg" role="group" aria-label={t('lesson.view')}>
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={v.id === view}
            onClick={() => setView(v.id)}
            data-testid={`view-${v.id}`}
          >
            {t(`view.${v.id}`)}
          </button>
        ))}
      </div>
      <p className="mHint" data-testid="reference-review">
        {m.review.status === 'expert-reviewed'
          ? fillSlots(t('lesson.reviewed'), {
              who: m.review.reviewer ?? '',
              date: m.review.date ?? '',
            })
          : t('lesson.pending')}
      </p>
      <p className="phaseCue" data-testid="phase-cue">
        <strong>{phase.label[locale]}.</strong> {phase.cue[locale]}
      </p>
      <input
        type="range"
        min={0}
        max={m.durationMs}
        step={20}
        value={Math.round(time)}
        aria-label={t('lesson.time')}
        aria-valuetext={phase.label[locale]}
        onChange={(e) => jump(Number(e.target.value))}
        data-testid="scrub"
      />
      <div className="row playRow">
        <button
          type="button"
          className="primary"
          onClick={() => setPlaying((p) => !p)}
          data-testid="play"
        >
          {t(playing ? 'lesson.pause' : 'lesson.play')}
        </button>
        <div className="seg" role="group" aria-label={t('speed')}>
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={s === speed}
              onClick={() => setSpeed(s)}
              data-testid={`speed-${s}`}
            >
              {String(s).replace('.', locale === 'vi' ? ',' : '.')}×
            </button>
          ))}
        </div>
      </div>
      <p className="mLabel">{t('lesson.phases')}</p>
      <div className="chipsRow">
        {m.phases.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={!playing && p.id === phase.id}
            onClick={() => jump((p.from + p.to) / 2)}
            data-testid={`phase-${p.id}`}
          >
            {p.label[locale]}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="muscleSwitch"
        role="switch"
        aria-checked={muscles}
        onClick={() => setMuscles((x) => !x)}
        data-testid="lesson-muscles"
      >
        <span className="switchTrack" aria-hidden />
        {t('muscle.view')}
      </button>
    </section>
  );
}

/** Main and helping muscles in words: colour is never the only sign. */
function MuscleRoles({ exercise }: { exercise: string }) {
  const { t, locale } = useI18n();
  const all = drawnMuscles(exercise);
  const top = Math.max(0, ...all.map((m) => m.level ?? 0));
  const main = all.filter((m) => top > 0 && m.level === top);
  const help = all.filter((m) => !main.includes(m));
  const list = (ms: typeof all) =>
    ms.map((m) => muscleName(m.group, locale)).join(', ');
  return (
    <section data-testid="lesson-muscle-roles">
      <h2>{t('lesson.muscles')}</h2>
      <p>{t('lesson.muscles.usual')}</p>
      <div className="muscleBody">
        <MuscleMap exercise={exercise} />
        <dl className="muscleRoles">
          <dt>{t('lesson.muscles.main')}</dt>
          <dd data-testid="muscles-main">{list(main)}</dd>
          <dt>{t('lesson.muscles.support')}</dt>
          <dd data-testid="muscles-support">{list(help)}</dd>
        </dl>
      </div>
      <MuscleNote />
    </section>
  );
}

function Evidence({ exercise }: { exercise: string }) {
  const { t, locale } = useI18n();
  const reg = EVIDENCE[exercise];
  if (!reg) return null;
  return (
    <details className="evidence" data-testid="evidence">
      <summary>{t('lesson.why')}</summary>
      <ul>
        {reg.claims.map((c) => (
          <li key={c.id}>
            <p>{c.claim[locale]}</p>
            <p className="mHint">
              {t(`lesson.basis.${c.basis}` as MessageKey)}.{' '}
              {c.references.map((id, i) => {
                const r = reg.references[id]!;
                return (
                  <span key={id}>
                    {i > 0 && '; '}
                    <a href={r.url} target="_blank" rel="noreferrer">
                      {r.title}
                    </a>
                    {r.opened === null && ` (${t('lesson.unread')})`}
                  </span>
                );
              })}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Lesson({ exercise }: { exercise: string }) {
  const { t, locale } = useI18n();
  const id = LESSONS[exercise] ? exercise : 'squat';
  const def = EXERCISES[id]!;
  const lesson = LESSONS[id]!;
  const m = REFERENCES[id]!;
  const [stance, setStance] = useState<Stance>(() => defaultStance(m));
  const claims = useMemo(
    () =>
      new Map<string, EvidenceClaim>(
        EVIDENCE[id]!.claims.map((c) => [c.id, c])
      ),
    [id]
  );
  const say = (c: string) => claims.get(c)!.claim[locale];
  const scope = commentScope(
    def,
    def.camera.view === 'front' ? 'front' : 'side',
    SESSION_CONTENT.coverage,
    locale
  );
  return (
    <article className="page lesson" data-testid="lesson">
      <h1>{def.name[locale]}</h1>
      <p className="lead">{lesson.purpose[locale]}</p>
      <StartSafety id={id} />
      <Player m={m} stance={stance} />

      <section>
        <h2>{t('lesson.start')}</h2>
        <ol>
          {lesson.start.map((x) => (
            <li key={x.en}>{x[locale]}</li>
          ))}
        </ol>
      </section>

      <section data-testid="stance">
        <h2>{t('lesson.feet')}</h2>
        <p>{t('lesson.feet.note')}</p>
        <FeetFromAbove m={m} stance={stance} />
        <div className="seg" role="group" aria-label={t('lesson.width')}>
          {WIDTHS.map((w) => (
            <button
              key={w}
              type="button"
              aria-pressed={stance.width === w}
              onClick={() => setStance((s) => ({ ...s, width: w }))}
              data-testid={`width-${w}`}
            >
              {t(`lesson.width.${w}` as MessageKey)}
            </button>
          ))}
        </div>
        <label className="toeSlider">
          {t('lesson.toes')}: {stance.toeOutDeg}°
          <input
            type="range"
            min={m.stance.toeOutDeg.min}
            max={m.stance.toeOutDeg.max}
            step={2}
            value={stance.toeOutDeg}
            onChange={(e) =>
              setStance((s) => ({ ...s, toeOutDeg: Number(e.target.value) }))
            }
            data-testid="toes"
          />
        </label>
      </section>

      <section>
        <h2>{t('lesson.tips')}</h2>
        <ul>
          {lesson.tips.map((c) => (
            <li key={c} data-claim={c}>
              {say(c)}
            </li>
          ))}
        </ul>
      </section>

      <MuscleRoles exercise={id} />

      <section>
        <h2>{t('lesson.camera')}</h2>
        <p>{t('lesson.camera.note')}</p>
        <ScopeList scope={scope} />
        {lesson.limits.map((c) => (
          <p key={c} data-claim={c}>
            {say(c)}
          </p>
        ))}
      </section>

      <section>
        <h2>{t('lesson.terms')}</h2>
        <ul>
          {lesson.terms.map((x) => (
            <li key={x.term.en}>
              <strong>{x.term[locale]}</strong>: {x.meaning[locale]}
            </li>
          ))}
        </ul>
        <h2>{t('lesson.levels')}</h2>
        <ul>
          {lesson.levels.map((x) => (
            <li key={x.name.en}>
              <strong>{x.name[locale]}</strong>: {x.how[locale]}
            </li>
          ))}
        </ul>
      </section>

      <section className="stopBox" data-testid="lesson-stop">
        <h2>
          <StatusIcon tone="danger" size={24} /> {t('lesson.stop')}
        </h2>
        <ul>
          {lesson.stop.map((x) => (
            <li key={x.en}>{x[locale]}</li>
          ))}
        </ul>
      </section>

      <Evidence exercise={id} />

      <div className="row stickyRow">
        <a
          className="button primary"
          href={`#/train?exercise=${id}`}
          data-testid="lesson-train"
        >
          {t('lesson.train')}
        </a>
        <a
          className="button"
          href={`#/train?exercise=${id}&mode=manual`}
          data-testid="lesson-manual"
        >
          {t('manual.start')}
        </a>
      </div>
    </article>
  );
}
