/**
 * "Nhìn cơ" (R20 MV-4, MV-5, ADR-0031): the front/back muscle map, the
 * exercise's muscles with their levels, the legend with its switch, and the
 * muscles a set worked. Every number shown comes from content/muscles; a
 * muscle with no measurement is dashed and says so.
 */
import { memo, useMemo, useRef } from 'react';
import { mapFigure, MAP_ASPECT, MAP_BOX, type LandmarkLike } from '@gfe/avatar';
import {
  loadBalance,
  setMuscleShares,
  TOP_GROUPS,
  type MuscleWeight,
  type PostureLoad,
} from '@gfe/core';
import { fillSlots } from '@gfe/session';
import { useI18n, type MessageKey } from '../lib/i18n';
import {
  drawnMuscles,
  EXERCISE_MUSCLES,
  muscleName,
  musclePaint,
  useMuscleView,
} from '../lib/muscles';
import { AvatarCanvas } from './AvatarCanvas';

const FACES: ReadonlyArray<{
  id: 'front' | 'back';
  landmarks: LandmarkLike[];
}> = [
  { id: 'front', landmarks: mapFigure('front') },
  { id: 'back', landmarks: mapFigure('back') },
];

/** A level's colour, or the dashed mark of "not measured". */
function Swatch({ level }: { level: number | null }) {
  return (
    <span
      className={`mSwatch ${level === null ? 'dashed' : `level${level}`}`}
      aria-hidden
    />
  );
}

/** Memoized: the screens around it render on every camera frame. */
export const MuscleMap = memo(function MuscleMap({
  exercise,
}: {
  exercise: string;
}) {
  const { t } = useI18n();
  const paint = useMemo(() => musclePaint(exercise), [exercise]);
  return (
    <div className="muscleMap" data-testid="muscle-map">
      {FACES.map((f) => (
        <figure key={f.id}>
          <AvatarCanvas
            landmarks={f.landmarks}
            aspect={MAP_ASPECT}
            box={MAP_BOX}
            muscles={paint}
            smooth={false}
            className="muscleFigure"
            label={t(`muscle.map.${f.id}`)}
          />
          <figcaption>{t(`muscle.${f.id}`)}</figcaption>
        </figure>
      ))}
    </div>
  );
});

/** What the colours are, word for word as QC-R20 4.4 fixed it. */
export function MuscleNote() {
  const { t } = useI18n();
  return (
    <p className="mHint" data-testid="muscle-honest">
      {t('muscle.honest')} <a href="#/sources">{t('muscle.sources')}</a>
    </p>
  );
}

/** Before a set and in the exercise's details. */
export function MuscleInfo({ exercise }: { exercise: string }) {
  const { t, locale } = useI18n();
  const data = EXERCISE_MUSCLES[exercise];
  if (!data) return null;
  return (
    <section className="muscleInfo" data-testid="muscle-info">
      <h3>{t('muscle.title')}</h3>
      <p>{data.why[locale]}</p>
      <div className="muscleBody">
        <MuscleMap exercise={exercise} />
        <ul className="muscleList">
          {drawnMuscles(exercise).map((m) => {
            const level = m.level ?? null;
            return (
              <li key={m.group} data-group={m.group} data-level={level ?? 'C'}>
                <Swatch level={level} />
                <span>
                  {muscleName(m.group, locale)}{' '}
                  <span className="muted small">
                    {level === null
                      ? t('muscle.unmeasured')
                      : t(`muscle.level.${level}` as MessageKey)}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <MuscleNote />
    </section>
  );
}

export function MuscleSwitch() {
  const { t } = useI18n();
  const [on, setOn] = useMuscleView();
  return (
    <button
      type="button"
      className="muscleSwitch"
      role="switch"
      aria-checked={on}
      onClick={() => setOn(!on)}
      data-testid="muscle-switch"
    >
      <span className="switchTrack" aria-hidden />
      {t('muscle.view')}
    </button>
  );
}

/** A new number at most this often, so that it can be read. */
const LOAD_EVERY_MS = 500;

/** The load from the person's posture (MV-3); gone as soon as it is unsure. */
export function LoadReadout({ load }: { load: PostureLoad }) {
  const { t } = useI18n();
  const kept = useRef<{ at: number; load: PostureLoad } | null>(null);
  const now = performance.now();
  if (
    !kept.current ||
    kept.current.load.kind !== load.kind ||
    now - kept.current.at >= LOAD_EVERY_MS
  )
    kept.current = { at: now, load };
  if (load.kind === 'legs') {
    const at = Math.round(100 * loadBalance(load));
    const more =
      Math.abs(at - 50) <= 5 ? 'even' : at > 50 ? 'hip' : ('knee' as const);
    return (
      <div className="loadRow" data-testid="load-joints">
        <span>{t('load.joints')}</span>
        <span className="loadBalance">
          {t('load.knee')}
          <span
            className="loadBar"
            role="img"
            aria-label={t(`load.more.${more}`)}
          >
            <span style={{ left: `${at}%` }} />
          </span>
          {t('load.hip')}
        </span>
      </div>
    );
  }
  const steady = kept.current.load;
  const share = steady.kind === 'hands' ? steady.share : load.share;
  return (
    <div className="loadRow" data-testid="load-hands">
      {fillSlots(t('load.hands'), {
        n: `${Math.round(100 * share)}`,
      })}
    </div>
  );
}

/** Over the picture during a set: the switch and what the colours mean. */
export function MuscleLegend({
  exercise,
  load = null,
}: {
  exercise: string;
  load?: PostureLoad | null;
}) {
  const { t } = useI18n();
  const [on] = useMuscleView();
  const muscles = drawnMuscles(exercise);
  if (muscles.length === 0) return null;
  const measured = muscles.some((m) => typeof m.level === 'number');
  const unmeasured = muscles.some((m) => typeof m.level !== 'number');
  return (
    <div className="wsMuscle" data-testid="muscle-legend">
      <MuscleSwitch />
      {on && measured && (
        <span className="muscleScale">
          {t('muscle.level.1')}
          {[1, 2, 3, 4].map((l) => (
            <Swatch key={l} level={l} />
          ))}
          {t('muscle.level.4')}
        </span>
      )}
      {on && unmeasured && (
        <span className="muscleScale">
          <Swatch level={null} />
          {t('muscle.unmeasured')}
        </span>
      )}
      {on && load && <LoadReadout load={load} />}
    </div>
  );
}

export type SetWork = {
  weights: readonly MuscleWeight[];
  workSec: number;
};

/** After a set (MV-5); nothing when no rep (or no second) counted. */
export function SetMuscles({
  exercise,
  work,
  counted,
}: {
  exercise: string;
  work: SetWork | null;
  /** Counted reps, or milliseconds held. */
  counted: number;
}) {
  const { t, locale } = useI18n();
  const shares = work
    ? setMuscleShares(work.weights, work.workSec, counted)
    : null;
  if (!shares) return null;
  return (
    <section className="muscleInfo" data-testid="set-muscles">
      <h3>{t('muscle.worked')}</h3>
      <div className="muscleBody">
        <MuscleMap exercise={exercise} />
        <ol className="muscleList">
          {shares.slice(0, TOP_GROUPS).map((s) => (
            <li key={s.group} data-group={s.group}>
              <Swatch level={s.level} />
              <span>
                {muscleName(s.group, locale)}{' '}
                {/* The order says enough: a share of the set in per cent
                    would read as a measurement of this person. */}
                <span className="muted small">
                  {s.level === null
                    ? t('muscle.unmeasured')
                    : t(`muscle.level.${s.level}` as MessageKey)}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <MuscleNote />
    </section>
  );
}
