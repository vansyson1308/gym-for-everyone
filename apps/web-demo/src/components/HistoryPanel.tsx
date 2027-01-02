/**
 * Workouts kept on this device (R21, ADR-0035): what was done, in plain
 * numbers. Counted, seen well enough and typed in by hand are told apart.
 */
import { useEffect, useState } from 'react';
import { fillSlots, MAX_WORKOUTS, type SavedWorkout } from '@gfe/session';
import { exerciseName, EXERCISES, GUIDANCE } from '../lib/content';
import { clock, useI18n, type MessageKey } from '../lib/i18n';
import { localData, useDrafts, useHistory, type Kept } from '../lib/localData';
import { settle } from '../lib/touch';
import { SAVE_TEXT } from './FlowSheets';
import { saveFile } from '../lib/share/share';

/** "10 lần (nhận xét được 8)" or "30 giây". */
function useSetText() {
  const { t } = useI18n();
  return (w: SavedWorkout, i: number): string => {
    const x = w.sets[i]!;
    if (x.heldMs !== null)
      return `${Math.floor(x.heldMs / 1000)} ${t('unit.s')}`;
    // Records before R21 have no time of a hold: not "0 times".
    if (EXERCISES[w.exercise]?.mode === 'hold') return t('history.noTime');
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

/**
 * One more question before something is deleted. The answers appear where
 * the finger is, so they ignore it for a moment.
 */
function Confirm({
  label,
  yes,
  testId,
  onYes,
}: {
  label: string;
  yes: string;
  testId: string;
  onYes: () => void;
}) {
  const { t } = useI18n();
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (sure) settle();
  }, [sure]);
  return (
    <div role="group" aria-label={label} tabIndex={-1}>
      {sure ? (
        <div className="row">
          <button
            type="button"
            className="danger"
            onClick={() => {
              setSure(false);
              // What follows moves up under the finger.
              settle();
              onYes();
            }}
            data-testid={`${testId}-yes`}
          >
            {yes}
          </button>
          <button type="button" onClick={() => setSure(false)}>
            {t('history.deleteNo')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setSure(true)}
          data-testid={testId}
        >
          {label}
        </button>
      )}
    </div>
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
      {onRemove && (
        <Confirm
          label={t('history.remove')}
          yes={t('history.removeYes')}
          testId="history-remove"
          onYes={onRemove}
        />
      )}
    </li>
  );
}

/** Deletes after one more question, and says whether it is really gone. */
export function DeleteData({
  label,
  done,
  run,
  testId,
}: {
  label: string;
  /** What is gone afterwards, in words. */
  done: string;
  run: () => boolean | Promise<boolean>;
  testId: string;
}) {
  const { t } = useI18n();
  const [result, setResult] = useState<'gone' | 'failed' | null>(null);
  return (
    <div className="deleteData">
      <Confirm
        label={label}
        yes={t('history.deleteYes')}
        testId={testId}
        onYes={() => {
          const ok = run();
          if (typeof ok === 'boolean') setResult(ok ? 'gone' : 'failed');
          else void ok.then((gone) => setResult(gone ? 'gone' : 'failed'));
        }}
      />
      {result && (
        <p role="status" data-testid={`${testId}-result`} data-result={result}>
          {result === 'gone' ? done : t('history.deleteFailed')}
        </p>
      )}
    </div>
  );
}

/** The last workouts, on the choose screen. */
export function HistoryShort() {
  const { t } = useI18n();
  const { workouts, damaged, unavailable } = useHistory();
  return (
    <section className="history" data-testid="history-short">
      <h2>{t('history.title')}</h2>
      {workouts.length === 0 ? (
        <p className="muted">
          {t(
            unavailable
              ? 'history.unreadable'
              : damaged
                ? 'history.damaged.short'
                : 'history.empty'
          )}{' '}
          {damaged && (
            <a href="#/history" data-testid="history-damaged-link">
              {t('history.title')}
            </a>
          )}
        </p>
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
  const { workouts, damaged, unavailable } = useHistory();
  const [shown, setShown] = useState(PAGE);
  const [removed, setRemoved] = useState<boolean | null>(null);
  const [exportFailed, setExportFailed] = useState(false);
  return (
    <article className="page" data-testid="history">
      <h1>{t('history.title')}</h1>
      <p className="note">
        {t('history.where')}{' '}
        {fillSlots(t('history.limit'), { n: String(MAX_WORKOUTS) })}
      </p>
      {damaged && (
        <p className="attentionText" data-testid="history-damaged">
          {t(workouts.length > 0 ? 'history.damaged' : 'history.damaged.short')}
        </p>
      )}
      <div className="row">
        <a className="button primary" href="#/train">
          {t('nav.train')}
        </a>
        {(workouts.length > 0 || damaged) && (
          <button
            type="button"
            onClick={() =>
              void saveFile(
                new File([localData.export()], 'gym-for-everyone.json', {
                  type: 'application/json',
                })
              ).then((r) => setExportFailed(r === 'failed'))
            }
            data-testid="history-export"
          >
            {t('history.export')}
          </button>
        )}
      </div>
      {exportFailed && (
        <p className="attentionText" role="status">
          {t('share.failed')}
        </p>
      )}
      <DeleteData
        label={t('history.delete')}
        done={t('history.deleted')}
        run={() => localData.clearHistory()}
        testId="history-delete"
      />
      {removed !== null && (
        <p
          role="status"
          data-testid="history-removed"
          data-result={removed ? 'gone' : 'failed'}
        >
          {t(removed ? 'history.removed' : 'history.deleteFailed')}
        </p>
      )}
      {workouts.length === 0 ? (
        !damaged && (
          <p
            className={unavailable ? 'attentionText' : 'muted'}
            data-testid={unavailable ? 'history-unreadable' : 'history-empty'}
          >
            {t(unavailable ? 'history.unreadable' : 'history.empty')}
          </p>
        )
      ) : (
        <ul className="workoutRows">
          {workouts.slice(0, shown).map((w) => (
            <WorkoutRow
              key={w.id}
              w={w}
              full
              onRemove={() => setRemoved(localData.remove(w.id))}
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

/** Workouts that a call or a reload cut off: keep them or let them go. */
export function DraftCard() {
  const { t } = useI18n();
  const drafts = useDrafts();
  const [failed, setFailed] = useState<Kept | null>(null);
  if (drafts.length === 0) return null;
  const save = () => {
    settle();
    const r = localData.keepDrafts();
    if (r !== 'saved') setFailed(r);
  };
  return (
    <section className="advice" data-testid="draft">
      <h3>
        {drafts.length === 1
          ? t('draft.title')
          : fillSlots(t('draft.titleMany'), { n: String(drafts.length) })}
      </h3>
      <ul className="workoutRows">
        {drafts.map((w) => (
          <WorkoutRow key={w.id} w={w} />
        ))}
      </ul>
      <div className="row">
        <button
          type="button"
          className="primary"
          onClick={save}
          data-testid="draft-save"
        >
          {t('draft.save')}
        </button>
        <button
          type="button"
          onClick={() => {
            settle();
            localData.dropDrafts();
          }}
          data-testid="draft-drop"
        >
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
