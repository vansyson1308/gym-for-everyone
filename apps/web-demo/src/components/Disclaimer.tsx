/**
 * The medical disclaimer (R30): one line on the home page, the whole of it
 * in the health check and on the privacy and terms pages. The words are in
 * `lib/legal.ts`, shared with the static pages.
 */
import { DISCLAIMER } from '../lib/legal';
import { useI18n } from '../lib/i18n';
import { StatusIcon } from './StatusIcon';

export function Disclaimer({ short = false }: { short?: boolean }) {
  const { locale, t } = useI18n();
  const d = DISCLAIMER[locale];
  if (short)
    return (
      <p className="disclaimer short" data-testid="disclaimer-short">
        {d.short}{' '}
        <a href="#/terms" data-testid="disclaimer-terms">
          {t('nav.terms')}
        </a>
      </p>
    );
  return (
    <section
      className="message attention small disclaimer"
      aria-labelledby="disclaimer-title"
      data-testid="disclaimer"
    >
      <StatusIcon tone="attention" size={22} />
      <div>
        <h3 id="disclaimer-title">{d.title}</h3>
        <ul>
          {d.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
