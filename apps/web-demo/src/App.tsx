import { useEffect, useMemo, useState } from 'react';
import type { Locale } from '@gfe/session';
import { I18nContext, STRINGS, type MessageKey } from './lib/i18n';
import { Camera } from './modes/Camera';
import { Preview, type PreviewParams } from './modes/Preview';
import { VideoScore } from './modes/VideoScore';
import { Privacy } from './pages/Privacy';
import { Sources } from './pages/Sources';

const ROUTES = ['preview', 'camera', 'video', 'sources', 'privacy'] as const;
type Route = (typeof ROUTES)[number];

/** `#/route?key=value` */
function parseHash(): { route: Route; q: URLSearchParams } {
  const h = window.location.hash.replace(/^#\/?/, '');
  const [path, query] = h.split('?');
  const route = (ROUTES as readonly string[]).includes(path ?? '')
    ? (path as Route)
    : 'preview';
  return { route, q: new URLSearchParams(query ?? '') };
}

const num = (q: URLSearchParams, k: string) =>
  q.has(k) ? Number(q.get(k)) : undefined;

export function App() {
  const [{ route, q }, setLoc] = useState(parseHash);
  const [locale, setLocale] = useState<Locale>(() =>
    parseHash().q.get('lang') === 'en' ? 'en' : 'vi'
  );
  useEffect(() => {
    const on = () => setLoc(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  // `kiosk=1`: the workout screen without its toolbar (showcase recording).
  const kiosk = q.get('kiosk') === '1';
  useEffect(() => {
    document.body.classList.toggle('kiosk', kiosk);
  }, [kiosk]);
  const i18n = useMemo(
    () => ({ locale, t: (k: MessageKey) => STRINGS[locale][k] }),
    [locale]
  );
  const t = i18n.t;
  const preview: PreviewParams = {
    set: q.get('set') ?? undefined,
    at: num(q, 'at'),
    speed: num(q, 'speed'),
    fps: num(q, 'fps'),
    end: q.get('end') === '0' ? false : undefined,
    rest: num(q, 'rest'),
    drive: q.get('drive') === '1',
  };
  const nav: Array<[Route, MessageKey]> = [
    ['preview', 'nav.preview'],
    ['camera', 'nav.camera'],
    ['video', 'nav.video'],
  ];
  return (
    <I18nContext.Provider value={i18n}>
      <header className="top">
        <div className="brand">
          <strong>{t('appName')}</strong>
          <span className="tagline">{t('tagline')}</span>
        </div>
        <button
          type="button"
          className="lang"
          onClick={() => setLocale(locale === 'vi' ? 'en' : 'vi')}
        >
          {t('language')}
        </button>
      </header>
      <nav className="tabs" aria-label="modes">
        {nav.map(([r, k]) => (
          <a
            key={r}
            href={`#/${r}`}
            className={r === route ? 'active' : ''}
            aria-current={r === route ? 'page' : undefined}
          >
            {t(k)}
          </a>
        ))}
      </nav>
      <main>
        {route === 'preview' && <Preview key={q.toString()} params={preview} />}
        {route === 'camera' && <Camera />}
        {route === 'video' && (
          <VideoScore
            params={{
              exercise: q.get('exercise') ?? undefined,
              delegate: q.get('delegate') === 'CPU' ? 'CPU' : undefined,
              fps: num(q, 'fps'),
            }}
          />
        )}
        {route === 'sources' && <Sources />}
        {route === 'privacy' && <Privacy />}
      </main>
      <footer className="commit">
        <p data-testid="privacy-line">{t('privacyLine')}</p>
        <p className="footLinks">
          <a
            href="#/sources"
            aria-current={route === 'sources' ? 'page' : undefined}
          >
            {t('nav.sources')}
          </a>
          <a
            href="#/privacy"
            aria-current={route === 'privacy' ? 'page' : undefined}
          >
            {t('nav.privacy')}
          </a>
        </p>
      </footer>
    </I18nContext.Provider>
  );
}
