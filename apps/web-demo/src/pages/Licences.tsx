/**
 * "Giấy phép" / "Licences" (R31): every third-party component in the app,
 * its licence and copyright notice, and each licence's full text once.
 * Same data as public/licenses.txt (lib/licences.ts).
 */
import { useI18n } from '../lib/i18n';
import {
  APP_LICENCE,
  byLicence,
  CC_BY_4_LEGALCODE,
  COMPONENTS,
  DOD_DISCLAIMER,
  DOD_DISCLAIMER_VI,
  LICENCE_NAMES,
  LICENCE_ORDER,
  LICENCE_SUMMARY,
  type LicenceId,
} from '../lib/licences';
import { APACHE_2_TEXT, MIT_TEXT } from '../lib/licenceTexts';
import { IN_ANDROID_APP } from '../lib/shell';

const FULL_TEXT: Partial<Record<LicenceId, string>> = {
  'MIT': MIT_TEXT,
  'Apache-2.0': APACHE_2_TEXT,
};

export function Licences() {
  const { t, locale } = useI18n();
  return (
    <article className="page licences" data-testid="licences">
      <h2>{t('licences.title')}</h2>
      <p>{t('licences.intro')}</p>
      <p>
        <a href="./licenses.txt" data-testid="licences-txt">
          {t('licences.txt')}
        </a>
      </p>
      {IN_ANDROID_APP && (
        <p data-testid="licences-android">{t('licences.android')}</p>
      )}
      <h3>{t('licences.app')}</h3>
      <p data-testid="licences-app">
        <a href={APP_LICENCE.url} rel="noreferrer noopener" target="_blank">
          {APP_LICENCE.name}
        </a>{' '}
        — {LICENCE_NAMES[APP_LICENCE.licence]}
        {APP_LICENCE.copyright.map((c) => (
          <span key={c} className="muted small licenceLine">
            {c}
          </span>
        ))}
      </p>
      <h3>{t('licences.components')}</h3>
      <ul className="licenceList">
        {COMPONENTS.map((c) => (
          <li key={c.id} data-testid={`licence-${c.id}`}>
            <a href={c.url} rel="noreferrer noopener" target="_blank">
              <strong>{c.name}</strong>
            </a>
            {c.npm && <code className="small"> {c.npm}</code>}
            <dl className="small">
              {c.version && (
                <>
                  <dt>{t('licences.version')}</dt>
                  <dd data-testid="licence-version">{c.version}</dd>
                </>
              )}
              <dt>{t('licences.licence')}</dt>
              <dd>
                {LICENCE_NAMES[c.licence]} ({t('licences.seeText')})
              </dd>
              <dt>
                {c.licence === 'PD-USGov' || c.licence === 'CC-BY-4.0'
                  ? t('licences.authors')
                  : t('licences.copyright')}
              </dt>
              <dd>{c.copyright}</dd>
              <dt>{t('licences.ships')}</dt>
              <dd>{c.ships[locale]}</dd>
            </dl>
          </li>
        ))}
      </ul>
      <h3>{t('licences.notices')}</h3>
      {COMPONENTS.filter((c) => c.notice).map((c) => (
        <pre key={c.id} className="licenceText" data-testid="licence-notice">
          {c.notice}
        </pre>
      ))}
      <h3>{t('licences.texts')}</h3>
      <p className="muted small">{t('licences.textsNote')}</p>
      {LICENCE_ORDER.map((id) => (
        <section key={id} data-testid={`licence-text-${id}`}>
          <h4>{LICENCE_NAMES[id]}</h4>
          <p className="small">{LICENCE_SUMMARY[id][locale]}</p>
          <p className="muted small">
            {t('licences.usedBy')}:{' '}
            {[
              ...(id === 'MIT' ? [APP_LICENCE.name] : []),
              ...byLicence(id).map((c) => c.name),
            ].join(' · ')}
          </p>
          {FULL_TEXT[id] && <pre className="licenceText">{FULL_TEXT[id]}</pre>}
          {id === 'CC-BY-4.0' && (
            <p>
              <a
                href={CC_BY_4_LEGALCODE}
                rel="noreferrer noopener"
                target="_blank"
              >
                {t('licences.legalcode')}
              </a>
            </p>
          )}
          {id === 'PD-USGov' && (
            <p data-testid="licences-dod" lang="en">
              {DOD_DISCLAIMER}
              {locale === 'vi' && (
                <span className="muted small licenceLine" lang="vi">
                  {DOD_DISCLAIMER_VI}
                </span>
              )}
            </p>
          )}
        </section>
      ))}
    </article>
  );
}
