/**
 * Workouts kept on this device (R21, ADR-0035): what was done, in plain
 * numbers. Counted, seen well enough and typed in by hand are told apart.
 */
import { useState } from 'react';
import {
  fillSlots,
  MAX_WORKOUTS,
  type SavedWorkout,
  type SaveResult,
} from '@gfe/session';
import { exerciseName, GUIDANCE } from '../lib/content';
import { clock, useI18n, type MessageKey } from '../lib/i18n';
import { localData, useDraft, useHistory } from '../lib/localData';
import { SAVE_TEXT } from './FlowSheets';
import { download } from '../lib/share/share';

/** "10 lần (nhận xét được 8)" or "30 giây". */
function useSetText() {
  const { t } = useI18n();
  return (w: SavedWorkout, i: number): string => {
    const x = w.sets[i]!;
    if (x.heldMs !== null)
      return `${Math.round(x.heldMs / 1000)} ${t('unit.s')}`;
    const n = `${x.counted} ${t('unit.times')}`;
    return x.assessed !== null && x.goodForm !== null && x.assessed < x.counted
      ? `${n} (${fillSlots(t('history.seen'), { n: String(x.assessed) })})`
      : n;
  };
}

function Tags({ w }: { w: SavedWorkout }) {
  const { t } = useI18n();
  const tags: MessageKey[] = [
    ...(w.source === 'manual' ? (['history.manual'] as const) : []),
    ...(w.end === 'early' ? (['history.early'] as const) : []),
    ...(w.end === 'discomfort' ? (['history.discomfort'] as const) : []),
  ];
  return (
    <>
      {tags.map((k) => (
        <span key={k} className="tag">
          {t(k)}
        </span>
      ))}
    </>
  );
}

export function WorkoutRow({
  w,
  full = false,
  onRemove,
}: {
  w: SavedWorkout;
  /** With efforts and rests, and a way to delete this one. */
  full?: boolean;
  onRemove?: () => void;
}) {
  const { t, locale } = useI18n();
  const setText = useSetText();
  const [sure, setSure] = useState(false);
  const at = new Date(w.date);
  return (
    <li className="workoutRow" data-testid="history-row" data-id={w.id}>
      <div>
        <strong>{exerciseName(w.exercise, locale)}</strong>
        <Tags w={w} />
        <div className="muted small">
          {at.toLocaleDateString(locale)}{' '}
          {at.toLocaleTimeString(locale, {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
      </div>
      {w.sets.length === 0 ? (
        <div className="muted">{t('history.none')}</div>
      ) : full ? (
        <ol className="setRows">
          {w.sets.map((x, i) => (
            <li key={i}>
              {setText(w, i)}
              {x.effort && (
                <span className="muted small">
                  {' '}
                  · {GUIDANCE.effort[x.effort][locale]}
                </span>
              )}
              {x.restMs !== null && (
                <span className="muted small">
                  {' '}
                  · {t('rest').toLowerCase()} {clock(x.restMs)}
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <div>{w.sets.map((_, i) => setText(w, i)).join(', ')}</div>
      )}
      {onRemove &&
        (sure ? (
          <div className="row">
            <button
              type="button"
              className="danger"
              onClick={onRemove}
              data-testid="history-remove-yes"
            >
              {t('history.removeYes')}
            </button>
            <button type="button" onClick={() => setSure(false)}>
              {t('history.deleteNo')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setSure(true)}
            data-testid="history-remove"
          >
            {t('history.remove')}
          </button>
        ))}
    </li>
  );
}

/** Deleting asks once more; then says whether everything is really gone. */
export function DeleteData({
  label,
  done,
  run,
  testId,
}: {
  label: string;
  /** What is gone afterwards, in words. */
  done: string;
  run: () => boolean;
  testId: string;
}) {
  const { t } = useI18n();
  const [step, setStep] = useState<'idle' | 'sure' | 'gone' | 'failed'>('idle');
  return (
    <div className="deleteData">
      {step === 'sure' ? (
        <div className="row">
          <button
            type="button"
            className="danger"
            onClick={() => setStep(run() ? 'gone' : 'failed')}
            data-testid={`${testId}-yes`}
          >
            {t('history.deleteYes')}
          </button>
          <button type="button" onClick={() => setStep('idle')}>
            {t('history.deleteNo')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setStep('sure')}
          data-testid={testId}
        >
          {label}
        </button>
      )}
      {(step === 'gone' || step === 'failed') && (
        <p role="status" data-testid={`${testId}-result`} data-result={step}>
          {step === 'gone' ? done : t('history.deleteFailed')}
        </p>
      )}
    </div>
  );
}

/** The last workouts, on the choose screen. */
export function HistoryShort() {
  const { t } = useI18n();
  const { workouts } = useHistory();
  return (
    <section className="history" data-testid="history-short">
      <h2>{t('history.title')}</h2>
      {workouts.length === 0 ? (
        <p className="muted">{t('history.empty')}</p>
      ) : (
        <>
          <ul>
            {workouts.slice(0, 3).map((w) => (
              <WorkoutRow key={w.id} w={w} />
            ))}
          </ul>
          <p>
            <a className="button" href="#/history" data-testid="history-all">
              {fillSlots(t('history.all'), { n: String(workouts.length) })}
            </a>
          </p>
        </>
      )}
    </section>
  );
}

/** Workouts shown at first, and with each "Xem thêm". */
const PAGE = 20;

/** Everything kept, with export and delete within reach above the list. */
export function HistoryPage() {
  const { t } = useI18n();
  const { workouts, damaged, newer } = useHistory();
  const [shown, setShown] = useState(PAGE);
  const [removed, setRemoved] = useState(false);
  return (
    <article className="page" data-testid="history">
      <h1>{t('history.title')}</h1>
      <p className="note">
        {t('history.where')}{' '}
        {fillSlots(t('history.limit'), { n: String(MAX_WORKOUTS) })}
      </p>
      {newer && (
        <p className="attentionText" data-testid="history-newer">
          {t('history.newer')}
        </p>
      )}
      {damaged && (
        <p className="attentionText" data-testid="history-damaged">
          {t('history.damaged')}
        </p>
      )}
      <div className="row">
        <a className="button primary" href="#/train">
          {t('nav.train')}
        </a>
        {(workouts.length > 0 || damaged || newer) && (
          <button
            type="button"
            onClick={() =>
              download(
                new File([localData.export()], 'gym-for-everyone.json', {
                  type: 'application/json',
                })
              )
            }
            data-testid="history-export"
          >
            {t('history.export')}
          </button>
        )}
      </div>
      <DeleteData
        label={t('history.delete')}
        done={t('history.deleted')}
        run={() => localData.clearHistory()}
        testId="history-delete"
      />
      {removed && (
        <p role="status" data-testid="history-removed">
          {t('history.removed')}
        </p>
      )}
      {workouts.length === 0 ? (
        <p className="muted" data-testid="history-empty">
          {t('history.empty')}
        </p>
      ) : (
        <ul className="workoutRows">
          {workouts.slice(0, shown).map((w) => (
            <WorkoutRow
              key={w.id}
              w={w}
              full
              onRemove={
                newer
                  ? undefined
                  : () => {
                      localData.remove(w.id);
                      setRemoved(true);
                    }
              }
            />
          ))}
        </ul>
      )}
      {workouts.length > shown && (
        <button
          type="button"
          className="big"
          onClick={() => setShown((n) => n + PAGE)}
          data-testid="history-more"
        >
          {fillSlots(t('history.more'), {
            n: String(workouts.length - shown),
          })}
        </button>
      )}
    </article>
  );
}

/** A workout that a call or a closed tab cut off: keep it or let it go. */
export function DraftCard() {
  const { t } = useI18n();
  const draft = useDraft();
  const [failed, setFailed] = useState<SaveResult | null>(null);
  if (!draft) return null;
  const close = () => localData.draft.clear();
  return (
    <section className="advice" data-testid="draft">
      <h3>{t('draft.title')}</h3>
      <ul className="workoutRows">
        <WorkoutRow w={draft} />
      </ul>
      <div className="row">
        <button
          type="button"
          className="primary"
          onClick={() => {
            localData.keep = true;
            const r = localData.save(draft);
            if (r === 'saved' || r === 'updated') close();
            else setFailed(r);
          }}
          data-testid="draft-save"
        >
          {t('draft.save')}
        </button>
        <button type="button" onClick={close} data-testid="draft-drop">
          {t('draft.drop')}
        </button>
      </div>
      {failed && (
        <p
          className="attentionText"
          role="status"
          data-testid="draft-failed"
          data-result={failed}
        >
          {t(SAVE_TEXT[failed])}
        </p>
      )}
    </section>
  );
}
