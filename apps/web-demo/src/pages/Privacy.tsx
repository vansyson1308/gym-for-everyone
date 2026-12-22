import { DeleteData } from '../components/HistoryPanel';
import { useI18n } from '../lib/i18n';
import { localData } from '../lib/localData';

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
      <p>{t('privacy.p6')}</p>
      <DeleteData
        label={t('privacy.all')}
        done={t('privacy.deleted')}
        run={() => localData.clearAll()}
        testId="delete-all"
      />
    </article>
  );
}
