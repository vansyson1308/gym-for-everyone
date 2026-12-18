/**
 * "Thêm vào màn hình chính?" (R14-web, MS-17 c): shown after a finished
 * workout, once, with a button to say no. iPhone and iPad Safari have no
 * install event: they get the written steps instead (R15-web, ADR-0020:
 * "Chia sẻ → Thêm vào Màn hình chính"), with a button to dismiss them.
 */
import { useState } from 'react';
import { useI18n } from '../lib/i18n';
import { answerInstall, installOffer, markOffered } from '../lib/pwa';

export function InstallPrompt() {
  const { t } = useI18n();
  // Decided once when the summary opens; marked as offered at once.
  const [offer] = useState(() => {
    const o = installOffer();
    if (o) markOffered();
    return o;
  });
  const [open, setOpen] = useState(offer !== null);
  if (!offer || !open) return null;
  const answer = (add: boolean) => {
    setOpen(false);
    void answerInstall(add);
  };
  return (
    <section
      className="install"
      role="dialog"
      aria-label={t('install.title')}
      data-testid="install-prompt"
      data-kind={offer}
    >
      <strong>{t('install.title')}</strong>
      {offer === 'ios' ? (
        <>
          <p className="note">{t('install.body')}</p>
          <p className="installSteps" data-testid="install-ios">
            {t('install.ios')}
          </p>
        </>
      ) : (
        <p className="note">{t('install.body')}</p>
      )}
      <div className="row">
        {offer === 'prompt' && (
          <button
            type="button"
            className="primary"
            onClick={() => answer(true)}
            data-testid="install-yes"
          >
            {t('install.yes')}
          </button>
        )}
        <button
          type="button"
          onClick={() => answer(false)}
          data-testid="install-no"
        >
          {offer === 'ios' ? t('install.ios.ok') : t('install.no')}
        </button>
      </div>
    </section>
  );
}
