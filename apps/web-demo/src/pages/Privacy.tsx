import { DeleteData } from '../components/HistoryPanel';
import { LegalDocView } from '../components/LegalDocView';
import { useI18n } from '../lib/i18n';
import { PRIVACY } from '../lib/legal';
import { localData } from '../lib/localData';

/** The privacy policy (R30), with the button that deletes it all. */
export function Privacy() {
  const { t, locale } = useI18n();
  return (
    <LegalDocView
      doc={PRIVACY[locale]}
      self="privacy"
      testId="privacy"
      after={{
        delete: (
          <DeleteData
            label={t('privacy.all')}
            done={t('privacy.deleted')}
            run={() => localData.clearAll()}
            testId="delete-all"
          />
        ),
      }}
    />
  );
}
