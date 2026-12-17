import { useI18n } from '../lib/i18n';

export function Privacy() {
  const { t } = useI18n();
  return (
    <article className="page" data-testid="privacy">
      <h2>{t('privacy.title')}</h2>
      <p>{t('privacy.p1')}</p>
      <p>{t('privacy.p2')}</p>
      <p>{t('privacy.p3')}</p>
      <p>{t('privacy.p4')}</p>
      <p>{t('privacy.p5')}</p>
    </article>
  );
}
