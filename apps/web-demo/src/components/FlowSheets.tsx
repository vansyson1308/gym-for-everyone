/**
 * The sheets around a set (R21, ADR-0034), shared by the camera workout and
 * the workout logged by hand: pause, rest, how it felt, the way out when
 * something hurts, the honest summary and the suggestion for next time.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  adviceAfter,
  adviceText,
  coverageLines,
  EFFORTS,
  fillSlots,
  noCorrectionText,
  toSaved,
  type Advice,
  type CommentScope,
  type Effort,
  type Missed,
  type SavedWorkout,
  type SaveResult,
  type WorkoutPlan,
  type WorkoutState,
  type WorkoutSummary,
} from '@gfe/session';
import { GUIDANCE, SESSION_CONTENT } from '../lib/content';
import { clock, useI18n, type MessageKey } from '../lib/i18n';
import { localData, useKeepChoice, useRecent } from '../lib/localData';
import { Sheet } from './Sheet';
import { StatusIcon, type Tone } from './StatusIcon';

/** "Đếm được 12 lần. Quan sát đủ để nhận xét 8 lần. …" */
export function Coverage({
  s,
  graded,
  skipCount = false,
}: {
  s: { counted: number; assessed: number; missed: readonly Missed[] };
  graded: boolean;
  /** The count already stands above in large type. */
  skipCount?: boolean;
}) {
  const { locale } = useI18n();
  const lines = coverageLines(s, graded, SESSION_CONTENT.coverage, locale);
  const shown = skipCount ? lines.slice(1) : lines;
  if (shown.length === 0) return null;
  return (
    <p className="coverage" data-testid="coverage">
      {shown.join(' ')}
    </p>
  );
}

/** The correction to work on, or what having none does and does not mean. */
export function CorrectionCard({
  correction,
  counted,
  assessed,
  graded,
  title,
  testId,
}: {
  correction: string | null;
  counted: number;
  assessed: number;
  graded: boolean;
  title: string;
  testId: string;
}) {
  const { locale } = useI18n();
  // Green only when nothing was left unseen: half a picture is no approval.
  const tone: Tone = correction
    ? 'attention'
    : graded && assessed > 0 && assessed === counted
      ? 'ok'
      : 'info';
  return (
    <div className={`wsCard inline ${tone}`} data-testid={testId}>
      <StatusIcon tone={tone} size={26} />
      <div className="wsCardText">
        {correction ? (
          <>
            <div className="wsCardTitle">{title}</div>
            <div className="wsCardDetail">{correction}</div>
          </>
        ) : (
          <div className="wsCardDetail">
            {noCorrectionText(
              { assessed },
              graded,
              SESSION_CONTENT.coverage,
              locale
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** What the camera comments on from here, what is on trial, what needs another view. */
export function ScopeList({ scope }: { scope: CommentScope }) {
  const { t } = useI18n();
  const rows: Array<[MessageKey, string[]]> = [
    ['scope.comments', scope.comments],
    ['scope.trial', scope.trial],
    ['scope.other', scope.otherView.map((x) => x.name)],
  ];
  return (
    <ul className="scope" data-testid="scope">
      {rows
        .filter(([, names]) => names.length > 0)
        .map(([k, names]) => (
          <li key={k}>
            <strong>{t(k)}</strong> {names.join(', ')}
          </li>
        ))}
    </ul>
  );
}

export function EffortQuestion({
  value,
  onPick,
}: {
  value: Effort | null;
  onPick: (e: Effort) => void;
}) {
  const { locale } = useI18n();
  const g = GUIDANCE.effort;
  return (
    <fieldset className="effort" data-testid="effort">
      <legend>{g.question[locale]}</legend>
      <div className="effortRow">
        {EFFORTS.map((e) => (
          <button
            key={e}
            type="button"
            aria-pressed={value === e}
            onClick={() => onPick(e)}
            data-testid={`effort-${e}`}
          >
            {g[e][locale]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function DiscomfortButton({ onClick }: { onClick: () => void }) {
  const { locale } = useI18n();
  return (
    <button
      type="button"
      className="hurts"
      onClick={onClick}
      data-testid="discomfort"
    >
      <StatusIcon tone="danger" size={20} />
      {GUIDANCE.discomfort.button[locale]}
    </button>
  );
}

/** Paused: go on, end here, or say that something hurts. */
export function PauseSheet({
  reason,
  done,
  modal,
  onResume,
  onEnd,
  onDiscomfort,
}: {
  reason: 'tap' | 'gap';
  /** What this set already has ("Hiệp này đã đếm 4 lần."). */
  done: string | null;
  /** No toolbar above it (the workout logged by hand). */
  modal?: boolean;
  onResume: () => void;
  onEnd: () => void;
  onDiscomfort: () => void;
}) {
  const { t } = useI18n();
  return (
    <Sheet
      label={t('pause.title')}
      testId="pause"
      data={{ reason }}
      modal={modal}
    >
      <h2>{t('pause.title')}</h2>
      {reason === 'gap' && <p>{t('pause.gap')}</p>}
      {done && <p data-testid="pause-done">{done}</p>}
      <button
        type="button"
        className="primary big"
        onClick={onResume}
        data-testid="resume"
      >
        {t('pause.resume')}
      </button>
      <p className="mHint">{t('pause.resumeHint')}</p>
      <div className="row">
        <button type="button" onClick={onEnd} data-testid="end-now">
          {t('flow.end')}
        </button>
        <DiscomfortButton onClick={onDiscomfort} />
      </div>
    </Sheet>
  );
}

/** Rest, for as long as the person needs. */
export function RestSheet({
  w,
  modal,
  last,
  children,
  onReady,
  onMore,
  onRate,
  onEnd,
  onDiscomfort,
}: {
  w: WorkoutState;
  modal?: boolean;
  /** What the set just done left behind. */
  last?: ReactNode;
  children?: ReactNode;
  onReady: () => void;
  onMore: () => void;
  onRate: (setIndex: number, e: Effort) => void;
  onEnd: () => void;
  onDiscomfort: () => void;
}) {
  const { t } = useI18n();
  const r = w.rest!;
  const over = r.waiting || r.remainingMs <= 0;
  const i = w.results.length - 1;
  return (
    <Sheet
      label={t('rest')}
      testId="rest"
      data={{ waiting: r.waiting ? 'true' : 'false' }}
      modal={modal}
    >
      <h2>{over ? t('restOver') : t('rest')}</h2>
      <div className="restValue" data-testid="rest-clock">
        {over ? clock(r.elapsedMs) : clock(r.remainingMs)}
      </div>
      <p className="restNote">
        {over
          ? t('rest.waiting')
          : `${t('rest.next')}: ${fillSlots(t('setOf'), {
              n: String(w.setIndex + 1),
              m: String(w.plan.sets),
            })}`}
      </p>
      <div className="row">
        <button
          type="button"
          className="primary"
          onClick={onReady}
          data-testid="skip"
        >
          {t('rest.ready')}
        </button>
        <button type="button" onClick={onMore} data-testid="rest-more">
          {t('rest.more')}
        </button>
      </div>
      {last}
      <EffortQuestion
        value={w.efforts[i] ?? null}
        onPick={(e) => onRate(i, e)}
      />
      {children}
      <div className="row">
        <button type="button" onClick={onEnd} data-testid="stop">
          {t('flow.end')}
        </button>
        <DiscomfortButton onClick={onDiscomfort} />
      </div>
    </Sheet>
  );
}

/** Something hurts: what to do now. No cheer, no plan, nothing to share. */
export function DiscomfortCard() {
  const { locale } = useI18n();
  const d = GUIDANCE.discomfort;
  return (
    <section className="discomfort" role="alert" data-testid="discomfort-card">
      <h2>
        <StatusIcon tone="danger" size={30} /> {d.title[locale]}
      </h2>
      <ol>
        {d.steps.map((s) => (
          <li key={s.en}>{s[locale]}</li>
        ))}
      </ol>
      <p className="mHint">{d.limit[locale]}</p>
    </section>
  );
}

export function AdviceCard({
  advice,
  heading,
  children,
}: {
  advice: Advice;
  heading?: string;
  children?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const a = adviceText(advice, GUIDANCE.advice, locale);
  return (
    <section className="advice" data-testid="advice" data-kind={advice.kind}>
      {heading && <p className="mLabel">{heading}</p>}
      <h3>{a.title}</h3>
      {a.plan && (
        <p className="advicePlan" data-testid="advice-plan">
          {a.plan}
        </p>
      )}
      <p>{a.reasons.join(' ')}</p>
      {advice.plan && <p className="mHint">{t('advice.yours')}</p>}
      {children}
    </section>
  );
}

export const SAVE_TEXT: Record<SaveResult, MessageKey> = {
  saved: 'history.saved',
  updated: 'history.saved',
  full: 'history.full',
  unavailable: 'history.unavailable',
  newer: 'history.newer',
  off: 'history.unavailable',
};

/**
 * Keeping this workout on the device. Off until asked for; the choice is
 * remembered, so the next workout is kept without asking again.
 */
export function useKeep(record: SavedWorkout | null) {
  // Read from the store: the choice can be taken back in another tab.
  const on = useKeepChoice() === true;
  const [result, setResult] = useState<SaveResult | null>(null);
  // Saved again whenever the record changes (an answer given later).
  const key = record ? JSON.stringify(record) : null;
  const latest = useRef(record);
  latest.current = record;
  useEffect(() => {
    if (!key || !latest.current) return;
    const r = on ? localData.save(latest.current) : null;
    setResult(r);
    // Not kept (or not possible): this tab still has it until it closes.
    if (r === 'saved' || r === 'updated')
      localData.drafts.drop(latest.current.id);
    else localData.drafts.write(latest.current);
  }, [on, key]);
  /** Why "yes" could not be written down: said, not just unticked. */
  const [refused, setRefused] = useState<SaveResult | null>(null);
  const toggle = (next: boolean) => {
    const r = localData.choose(next);
    setRefused(next && r !== 'saved' ? r : null);
    if (!next && record) localData.unkeep(record.id);
  };
  return { on, result: on ? result : refused, toggle };
}

export function KeepToggle({ record }: { record: SavedWorkout | null }) {
  const { t } = useI18n();
  const k = useKeep(record);
  const failed = k.result !== 'saved' && k.result !== 'updated';
  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={k.on}
          onChange={(e) => k.toggle(e.target.checked)}
          data-testid="history-keep"
        />
        {t('history.keep')}
      </label>
      {k.result && (
        <p
          className={failed ? 'attentionText' : 'mHint'}
          role="status"
          data-testid="keep-result"
          data-result={k.result}
        >
          {t(SAVE_TEXT[k.result])}
        </p>
      )}
    </>
  );
}

/** The suggestion after this workout, with what is kept on the device. */
export function useAdvice(
  plan: WorkoutPlan,
  s: WorkoutSummary | null,
  exercise: string,
  id: string
): Advice | null {
  const workouts = useRecent();
  return useMemo(
    () => s && adviceAfter(plan, s, workouts, exercise, id),
    [plan, s, workouts, exercise, id]
  );
}

/**
 * End of a workout, for both ways of training: the answer to how the last
 * set felt, the suggestion, keeping it, and what to do next.
 */
export function AfterWorkout({
  w,
  s,
  exercise,
  id,
  onRate,
  onDiscomfort,
  between,
}: {
  w: WorkoutState;
  s: WorkoutSummary;
  exercise: string;
  /** Id of the record (start time and exercise). */
  id: string;
  onRate: (setIndex: number, e: Effort) => void;
  onDiscomfort: () => void;
  between?: ReactNode;
}) {
  const { t } = useI18n();
  const last = w.results.length - 1;
  const worked = s.counted > 0 || (s.heldMs ?? 0) >= 1000;
  const hurt = s.end === 'discomfort';
  // Pain is worth remembering before the first repetition, too.
  const record = useMemo(
    () =>
      worked || hurt
        ? toSaved(id, id.split('#')[0]!, exercise, w.plan, s)
        : null,
    [s, id, exercise, worked, hurt, w.plan]
  );
  useEffect(() => {
    if (hurt && record) localData.noteHurt(record);
  }, [hurt, record]);
  const advice = useAdvice(w.plan, s, exercise, id);
  return (
    <>
      {!hurt && worked && last >= 0 && (
        <EffortQuestion
          value={w.efforts[last] ?? null}
          onPick={(e) => onRate(last, e)}
        />
      )}
      {!hurt && worked && advice && (
        <AdviceCard advice={advice}>
          <p className="mHint">{t('advice.when')}</p>
        </AdviceCard>
      )}
      {record && <KeepToggle record={record} />}
      {between}
      {!hurt && <DiscomfortButton onClick={onDiscomfort} />}
    </>
  );
}
