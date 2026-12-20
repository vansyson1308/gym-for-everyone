/**
 * Per-rep knee values of a set (ADR-0025): safety first, then the values
 * the camera view allows (FPPA per leg from the front for single-leg tasks,
 * knee bend from the side), the measurement-error note, published values
 * as context only (with citations) and the disclaimer. No risk label, no
 * target, no "correct depth".
 */
import type { KneeRep, KneeSetReport, KneeStat } from '@gfe/core';
import { useI18n, type MessageKey } from '../lib/i18n';
import { StatusIcon } from './StatusIcon';

/** Published FPPA values shown as context, single-leg squat seen from the front. */
export const KNEE_CONTEXT: ReadonlyArray<{ key: MessageKey; url: string }> = [
  {
    key: 'knee.context.nak20',
    url: 'https://doi.org/10.1016/j.ptsp.2020.05.011',
  },
  {
    key: 'knee.context.her14',
    url: 'https://doi.org/10.1016/j.knee.2013.11.011',
  },
];

/** Exercises whose published FPPA values are shown as context. */
const CONTEXT_EXERCISES = new Set(['single-leg-squat']);

export function deg(x: number | null | undefined, locale: 'vi' | 'en') {
  if (x === null || x === undefined) return '—';
  const s = x.toFixed(1);
  return `${locale === 'vi' ? s.replace('.', ',') : s}°`;
}

type Col = { key: MessageKey; value: (r: KneeRep) => number | null };

export function kneeColumns(report: KneeSetReport): Col[] {
  const cols: Col[] = [];
  if (report.fppa) {
    cols.push(
      { key: 'knee.fppaLeft', value: (r) => r.fppaLeft },
      { key: 'knee.fppaRight', value: (r) => r.fppaRight },
      { key: 'knee.fppaDiff', value: (r) => r.fppaDiff }
    );
  }
  if (report.flexion) cols.push({ key: 'knee.flex', value: (r) => r.flexNear });
  cols.push({ key: 'knee.lean', value: (r) => r.trunkLeanBottom });
  return cols;
}

type SummaryKey = keyof KneeSetReport['summary'];

const SUMMARY_OF: Partial<Record<MessageKey, SummaryKey>> = {
  'knee.fppaLeft': 'fppaLeft',
  'knee.fppaRight': 'fppaRight',
  'knee.fppaDiff': 'fppaDiff',
  'knee.flex': 'flexNear',
  'knee.lean': 'trunkLeanBottom',
};

export function KneeReport({
  report,
  exercise,
}: {
  report: KneeSetReport;
  exercise: string;
}) {
  const { t, locale } = useI18n();
  const cols = kneeColumns(report);
  const reason = report.nullReasons.fppaLeft ?? report.nullReasons.flexNear;
  const mean = (c: Col): KneeStat | null => {
    const k = SUMMARY_OF[c.key];
    return k ? report.summary[k] : null;
  };
  return (
    <section
      className="kneeReport"
      data-testid="knee-report"
      data-view={report.view}
    >
      <div className="message attention small" data-testid="knee-safety">
        <StatusIcon tone="attention" size={22} />
        <span>{t('knee.safety')}</span>
      </div>
      <h3>{t('knee.title')}</h3>
      <p className="muted small">
        {t(report.view === 'front' ? 'knee.view.front' : 'knee.view.side')}
        {report.flexion && report.nearSide && (
          <>
            {' ('}
            {t(
              report.nearSide === 'left' ? 'knee.near.left' : 'knee.near.right'
            )}
            {')'}
          </>
        )}
      </p>
      {report.reps.length === 0 ? (
        <p data-testid="knee-none">{t('knee.noReps')}</p>
      ) : (
        <table className="kneeTable" data-testid="knee-table">
          <thead>
            <tr>
              <th>{t('knee.rep')}</th>
              {cols.map((c) => (
                <th key={c.key}>{t(c.key)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.reps.map((r) => (
              <tr key={r.index} data-testid="knee-row">
                <td>{r.index}</td>
                {cols.map((c) => (
                  <td key={c.key}>{deg(c.value(r), locale)}</td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>{t('knee.mean')}</th>
              {cols.map((c) => (
                <td key={c.key}>{deg(mean(c)?.mean, locale)}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      )}
      {reason && (
        <p className="muted small" data-testid="knee-null">
          {t(`knee.null.${reason}` as MessageKey)}
        </p>
      )}
      <p className="small" data-testid="knee-mdc">
        {t('knee.mdc')}
      </p>
      {report.fppa && CONTEXT_EXERCISES.has(exercise) && (
        <div className="small" data-testid="knee-context">
          <div className="muted">{t('knee.context')}</div>
          <ul>
            {KNEE_CONTEXT.map((c) => (
              <li key={c.key}>
                {t(c.key)}{' '}
                <a href={c.url} target="_blank" rel="noreferrer noopener">
                  {c.url}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="muted small" data-testid="knee-disclaimer">
        {t('knee.disclaimer')}
      </p>
    </section>
  );
}
