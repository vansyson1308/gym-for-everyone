/**
 * Per-rep knee values of a set (ADR-0025, R16 second pass): safety first,
 * then the values of the stance leg that the camera view allows (FPPA from
 * the front for single-leg tasks, only with a square camera and a moderate
 * depth; knee bend from the side), why a value is withheld, the
 * measurement-error note, published values as context only (with citations,
 * and only beside an FPPA the set actually shows) and the disclaimer. No
 * risk label, no target, no "correct depth".
 */
import type { KneeRep, KneeSetReport, KneeStat } from '@gfe/core';
import { useI18n, type MessageKey } from '../lib/i18n';
import { StatusIcon } from './StatusIcon';

/**
 * Published FPPA values shown as context, single-leg squat seen from the
 * front. R17: the prospective pain cut-off (Nakagawa 2020) is not shown to
 * people (it reads as a risk statement next to their own value); it stays
 * as background in docs/KNEE_EXERCISES.md.
 */
export const KNEE_CONTEXT: ReadonlyArray<{ key: MessageKey; url: string }> = [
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

type SummaryKey = keyof KneeSetReport['summary'];

type Col = {
  key: MessageKey;
  value: (r: KneeRep) => number | null;
  summary: SummaryKey;
};

export function kneeColumns(report: KneeSetReport): Col[] {
  const cols: Col[] = [];
  if (report.fppa && !report.nullReasons.fppa) {
    cols.push({ key: 'knee.fppa', value: (r) => r.fppa, summary: 'fppa' });
  }
  if (report.flexion) {
    cols.push({ key: 'knee.flex', value: (r) => r.flex, summary: 'flex' });
  }
  cols.push({
    key: 'knee.lean',
    value: (r) => r.trunkLeanBottom,
    summary: 'trunkLeanBottom',
  });
  return cols;
}

/** Per-rep reasons a stance value is withheld (set-wide reasons excluded). */
export function kneeRepNotes(
  report: KneeSetReport
): Array<{ rep: number; key: MessageKey }> {
  const out: Array<{ rep: number; key: MessageKey }> = [];
  for (const r of report.reps) {
    const why = report.flexion ? r.flexWithheld : r.fppaWithheld;
    if (why === 'noStance' || why === 'depth' || why === 'notVisible') {
      out.push({ rep: r.index, key: `knee.why.${why}` as MessageKey });
    }
  }
  return out;
}

/** Set-wide reason a knee value is not shown (view, task or camera). */
export function kneeSetNote(report: KneeSetReport): MessageKey | null {
  const why = report.nullReasons.fppa ?? report.nullReasons.flex;
  return why ? (`knee.null.${why}` as MessageKey) : null;
}

/**
 * Published values are context for a shown FPPA only (R17): never when FPPA
 * is withheld for the set, or no rep has an FPPA value.
 */
export function showKneeContext(
  report: KneeSetReport,
  exercise: string
): boolean {
  return (
    CONTEXT_EXERCISES.has(exercise) &&
    report.fppa &&
    !report.nullReasons.fppa &&
    report.summary.fppa !== null &&
    report.reps.some((r) => r.fppa !== null)
  );
}

export function KneeReport({
  report,
  exercise,
}: {
  report: KneeSetReport;
  exercise: string;
}) {
  const { t, locale } = useI18n();
  const cols = kneeColumns(report);
  const setNote = kneeSetNote(report);
  const repNotes = kneeRepNotes(report);
  const mean = (c: Col): KneeStat | null => report.summary[c.summary];
  const stance = (r: KneeRep) =>
    report.stanceRule === 'higherAnkle'
      ? t('knee.stance.higherAnkle')
      : r.stance === null
        ? '—'
        : t(r.stance === 'left' ? 'knee.stance.left' : 'knee.stance.right');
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
      </p>
      {report.reps.length === 0 ? (
        <p data-testid="knee-none">{t('knee.noReps')}</p>
      ) : (
        <table className="kneeTable" data-testid="knee-table">
          <thead>
            <tr>
              <th>{t('knee.rep')}</th>
              <th>{t('knee.stance')}</th>
              {cols.map((c) => (
                <th key={c.key}>{t(c.key)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.reps.map((r) => (
              <tr key={r.index} data-testid="knee-row">
                <td>{r.index}</td>
                <td>{stance(r)}</td>
                {cols.map((c) => (
                  <td key={c.key}>{deg(c.value(r), locale)}</td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>{t('knee.mean')}</th>
              <td />
              {cols.map((c) => (
                <td key={c.key}>{deg(mean(c)?.mean, locale)}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      )}
      {setNote && (
        <p className="muted small" data-testid="knee-null">
          {t(setNote)}
        </p>
      )}
      {repNotes.length > 0 && (
        <ul className="muted small" data-testid="knee-rep-notes">
          {repNotes.map((n) => (
            <li key={n.rep}>
              {t('knee.rep')} {n.rep}: {t(n.key)}
            </li>
          ))}
        </ul>
      )}
      <p className="small" data-testid="knee-mdc">
        {t('knee.mdc')}
      </p>
      {showKneeContext(report, exercise) && (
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
