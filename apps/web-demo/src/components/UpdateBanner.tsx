import { useI18n } from '../lib/i18n';
import { applyUpdate, useUpdate } from '../lib/pwa';

/** "A new version is ready" with a reload button (MS-13 version update). */
export function UpdateBanner() {
  const { t } = useI18n();
  const ready = useUpdate();
  if (!ready) return null;
  return (
    <div className="updateBanner" role="status" data-testid="update-banner">
      <span>{t('update.ready')}</span>
      <button type="button" data-testid="update-reload" onClick={applyUpdate}>
        {t('update.reload')}
      </button>
    </div>
  );
}
