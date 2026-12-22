/**
 * The workout screen's information (docs/DESIGN.md §3): one huge number,
 * one message, metrics with units, signal, slowdown, summary and rest.
 */
import type { SessionState } from '@gfe/session';
import { clock, seconds, useI18n } from '../lib/i18n';
import { isProvisional } from '../lib/countStyle';
import { angleKey } from '../lib/messages';
import { SignalTrace } from './SignalTrace';
import { CorrectionCard, Coverage } from './FlowSheets';
import { StatusIcon } from './StatusIcon';
import { RepChip } from './WorkoutScreen';

export function BigNumber({ state }: { state: SessionState }) {
  const { t } = useI18n();
  if (state.support.timerMode) {
    return (
      <div className="big" data-testid="big-number">
        <div className="bigValue timer">{clock(state.elapsedMs)}</div>
        <div className="bigSub">
          <StatusIcon tone="attention" size={22} /> {t('timerMode')}
        </div>
      </div>
    );
  }
  if (state.mode === 'hold' && state.hold) {
    return (
      <div className="big" data-testid="big-number">
        <div className="bigValue">
          {Math.floor(state.hold.heldMs / 1000)}
          <span className="bigUnit">{t('unit.s')}</span>
        </div>
        <div className="bigSub">
          {t('held')}
          {state.hold.targetMs !== null
            ? ` / ${Math.round(state.hold.targetMs / 1000)} ${t('unit.s')}`
            : ''}
        </div>
      </div>
    );
  }
  const r = state.reps;
  const provisional = isProvisional(r);
  return (
    <div className="big" data-testid="big-number">
      <div className="bigRow">
        <div
          className="bigValue"
          data-testid="count"
          data-confirmed={r.confirmed}
          data-held={r.held}
          data-provisional={provisional ? 'true' : 'false'}
        >
          <span
            className={provisional ? 'bigNum unconfirmed' : 'bigNum'}
            data-n={r.shown}
          >
            {r.shown}
          </span>
          {r.target !== null && <span className="bigTarget">/{r.target}</span>}
        </div>
        {r.withdrawn !== null ? (
          <div className="provisional" role="status" data-testid="recount">
            <span className="provLabel">{t('recount')}</span>
          </div>
        ) : (
          r.held > 0 && (
            <div className="provisional" data-testid="provisional">
              <span className="provLabel">{t('confirming')}</span>
            </div>
          )
        )}
      </div>
      <div className="bigSub">
        {r.left !== null
          ? `${t('left')} ${r.left} ${t('unit.reps')}`
          : t('unit.reps')}
      </div>
    </div>
  );
}

/**
 * The one message slot (docs/DESIGN.md rule 3), by priority: safety, why
 * the timer replaced counting, form/range correction, slowdown, coach line.
 */
function Message({ state }: { state: SessionState }) {
  const c = state.correction;
  if (c && c.kind === 'safety') {
    return (
      <div
        className="message danger"
        role="status"
        data-testid="correction"
        data-kind={c.kind}
      >
        <StatusIcon tone="danger" size={30} />
        <span>{c.text}</span>
      </div>
    );
  }
  if (state.support.timerMode && state.support.message) {
    return (
      <div
        className="message attention small"
        role="status"
        data-testid="timer-reason"
      >
        <StatusIcon tone="attention" size={22} />
        <span>{state.support.message}</span>
      </div>
    );
  }
  if (c) {
    return (
      <div
        className="message attention"
        role="status"
        data-testid="correction"
        data-kind={c.kind}
      >
        <StatusIcon tone="attention" size={30} />
        <span>{c.text}</span>
      </div>
    );
  }
  if (state.slowdown?.active && state.slowdown.message) {
    return (
      <div className="message attention" role="status" data-testid="slowdown">
        <StatusIcon tone="attention" size={30} />
        <span>{state.slowdown.message}</span>
      </div>
    );
  }
  if (state.hint) {
    return (
      <div className="message info small" role="status" data-testid="hint">
        <StatusIcon tone="info" size={22} />
        <span>{state.hint.text}</span>
      </div>
    );
  }
  const line = state.coach;
  return (
    <div className="message coach" role="status" data-testid="coach-line">
      {line ? <span>{line.text}</span> : <span className="muted">…</span>}
    </div>
  );
}

function Metrics({ state }: { state: SessionState }) {
  const { t, locale } = useI18n();
  const last = state.lastRep;
  const tempo = last?.tempo;
  return (
    <div className="metrics">
      <div className="metric">
        <div className="mLabel">{t('phase')}</div>
        <div className="mValue">
          {state.phase ? t(`phase.${state.phase}`) : t('noData')}
        </div>
      </div>
      {state.mode === 'rep' && (
        <>
          <div className="metric wide">
            <div className="mLabel">{t('tempo')}</div>
            <div className="mValue">
              {tempo
                ? `${seconds(tempo.downMs, locale)} · ${seconds(tempo.holdMs, locale)} · ${seconds(tempo.upMs, locale)} ${t('unit.s')}`
                : t('noData')}
            </div>
            <div className="mHint">
              {t('tempo.down')} · {t('tempo.hold')} · {t('tempo.up')}
            </div>
          </div>
          <div className="metric">
            <div className="mLabel">{t('rom')}</div>
            <div className="mValue">
              {last?.romPct != null
                ? `${Math.round(last.romPct)}${t('depth.unit')}`
                : t('noData')}
            </div>
          </div>
          <div className="metric">
            <div className="mLabel">{t('score')}</div>
            <div className="mValue">
              {last ? `${last.score}/100` : t('noData')}
            </div>
          </div>
          {last?.travelCm != null && (
            <div className="metric">
              <div className="mLabel">↕</div>
              <div className="mValue">≈ {Math.round(last.travelCm)} cm</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function RepChips({ state }: { state: SessionState }) {
  const { t } = useI18n();
  if (state.repHistory.length === 0) return null;
  return (
    <div className="chips" aria-label={t('repList')}>
      {state.repHistory.slice(-12).map((r) => (
        <RepChip key={r.n} r={r} />
      ))}
    </div>
  );
}

export function Summary({ state }: { state: SessionState }) {
  const { t, locale } = useI18n();
  const s = state.summary;
  if (!s) return null;
  return (
    <section className="summary" data-testid="summary">
      <h3>{t('summary')}</h3>
      <dl>
        {state.mode === 'rep' ? (
          <>
            <dt>{t('counted')}</dt>
            <dd>
              {s.confirmedReps} {t('unit.reps')}
            </dd>
            <dt>{t('goodForm')}</dt>
            <dd>
              {s.graded && s.assessedReps > 0
                ? `${s.goodFormReps}/${s.assessedReps}`
                : t('noForm.summary')}
            </dd>
          </>
        ) : (
          <>
            <dt>{t('summary.held')}</dt>
            <dd>
              {seconds(s.heldMs ?? 0, locale)} {t('unit.s')}
            </dd>
          </>
        )}
        <dt>{t('summary.time')}</dt>
        <dd>
          {seconds(s.durationMs, locale)} {t('unit.s')}
        </dd>
        {s.avgTempo && (
          <>
            <dt>{t('summary.tempo')}</dt>
            <dd>
              {seconds(s.avgTempo.downMs, locale)} ·{' '}
              {seconds(s.avgTempo.holdMs, locale)} ·{' '}
              {seconds(s.avgTempo.upMs, locale)} {t('unit.s')}
            </dd>
          </>
        )}
        {s.avgScore !== null && (
          <>
            <dt>{t('summary.score')}</dt>
            <dd>{Math.round(s.avgScore)}/100</dd>
          </>
        )}
      </dl>
      {state.mode === 'rep' && (
        <Coverage
          s={{
            counted: s.confirmedReps,
            assessed: s.assessedReps,
            missed: s.missed,
          }}
          graded={s.graded}
          skipCount
        />
      )}
      {(s.mainCorrection || state.mode === 'rep') && (
        <CorrectionCard
          correction={s.mainCorrection}
          counted={s.confirmedReps}
          assessed={s.assessedReps}
          graded={s.graded}
          title={t('summary.main')}
          testId="main-correction"
        />
      )}
      {state.rest && (
        <div className="rest" data-testid="rest">
          <div className="mLabel">
            {state.status === 'restOver' ? t('restOver') : t('rest')}
          </div>
          <div className="restValue">{clock(state.rest.remainingMs)}</div>
        </div>
      )}
    </section>
  );
}

export function SupportBadge({ state }: { state: SessionState }) {
  const { t, locale } = useI18n();
  const fps = state.support.fps;
  const low = state.support.timerMode;
  return (
    <span
      className={`badge ${low ? 'attention' : 'info'}`}
      data-testid="fps"
      title={t('support.fps')}
    >
      {fps === null
        ? '…'
        : locale === 'vi'
          ? fps.toFixed(1).replace('.', ',')
          : fps.toFixed(1)}{' '}
      {t('unit.fps')}
    </span>
  );
}

export function WorkoutPanel({ state }: { state: SessionState }) {
  const { t } = useI18n();
  const ended = state.summary !== null;
  return (
    <div className={ended ? 'panel ended' : 'panel'}>
      <BigNumber state={state} />
      {!ended && <Message state={state} />}
      {!ended && <Metrics state={state} />}
      {!ended && state.mode === 'rep' && (
        <SignalTrace
          signal={state.signal}
          t={state.t}
          label={`${t(angleKey(state.signal.measure))} (°)`}
        />
      )}
      {!ended && <RepChips state={state} />}
      <Summary state={state} />
      {ended && <RepChips state={state} />}
    </div>
  );
}
