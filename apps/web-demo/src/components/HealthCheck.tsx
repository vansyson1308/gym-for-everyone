/**
 * The health check before the first camera workout (R30, SPEC §11). Six
 * yes/no questions in the project's own words (not the PAR-Q+). Any "yes":
 * the advice to talk to a doctor or physiotherapist first, and "Continue"
 * only once the person ticks that they understand and take responsibility.
 *
 * The answers live in this component's state and nowhere else; on
 * "Continue" only the date is written (`lib/healthCheck.ts`).
 */
import { useId, useState } from 'react';
import {
  allAnswered,
  anyYes,
  healthCheck,
  HEALTH_QUESTIONS,
  mayContinue,
  type HealthAnswers,
} from '../lib/healthCheck';
import { useI18n, type MessageKey } from '../lib/i18n';
import { Disclaimer } from './Disclaimer';
import { StatusIcon } from './StatusIcon';

export function HealthCheck({
  onDone,
  onBack,
}: {
  onDone: () => void;
  onBack: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [answers, setAnswers] = useState<HealthAnswers>({});
  const [accepted, setAccepted] = useState(false);
  const yes = anyYes(answers);
  const ok = mayContinue(answers, accepted);
  const hint = !allAnswered(answers)
    ? t('health.needAll')
    : yes && !accepted
      ? t('health.needAccept')
      : null;
  return (
    <div className="healthCheck" data-testid="health-check-body">
      <h2 id={`${id}-title`}>{t('health.title')}</h2>
      <Disclaimer />
      <p>{t('health.intro')}</p>
      {/* No <form>: the page's CSP has `form-action 'none'`. */}
      <div>
        {HEALTH_QUESTIONS.map((q, i) => (
          <fieldset key={q} className="healthQ" data-testid={`health-q-${q}`}>
            <legend>
              {i + 1}. {t(`health.q.${q}` as MessageKey)}
            </legend>
            <div className="healthYesNo">
              {([true, false] as const).map((v) => (
                <label key={String(v)}>
                  <input
                    type="radio"
                    name={`${id}-${q}`}
                    checked={answers[q] === v}
                    onChange={() => {
                      setAnswers((a) => ({ ...a, [q]: v }));
                      // A changed answer asks for the tick again.
                      if (v) setAccepted(false);
                    }}
                    data-testid={`health-${q}-${v ? 'yes' : 'no'}`}
                  />
                  {t(v ? 'health.yes' : 'health.no')}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <div aria-live="polite">
          {yes && (
            <div
              className="message attention small healthAdvice"
              data-testid="health-advice"
            >
              <StatusIcon tone="attention" size={22} />
              <div>
                <p>{t('health.advice')}</p>
                <label className="healthAccept">
                  <input
                    type="checkbox"
                    checked={accepted}
                    onChange={(e) => setAccepted(e.target.checked)}
                    data-testid="health-accept"
                  />
                  {t('health.accept')}
                </label>
              </div>
            </div>
          )}
        </div>
        <p className="muted small">{t('health.again')}</p>
        {hint && (
          <p
            id={`${id}-hint`}
            className="muted small"
            data-testid="health-hint"
          >
            {hint}
          </p>
        )}
        <div className="row healthActions">
          <button
            type="button"
            className="primary big"
            disabled={!ok}
            onClick={() => {
              if (!ok) return;
              healthCheck.markDone();
              onDone();
            }}
            aria-describedby={hint ? `${id}-hint` : undefined}
            data-testid="health-continue"
          >
            {t('health.continue')}
          </button>
          <button
            type="button"
            className="big"
            onClick={onBack}
            data-testid="health-back"
          >
            {t('health.back')}
          </button>
        </div>
      </div>
      <p className="footLinks">
        <a href="#/terms" data-testid="health-terms">
          {t('nav.terms')}
        </a>
        <a href="#/privacy" data-testid="health-privacy">
          {t('nav.privacy')}
        </a>
      </p>
    </div>
  );
}
