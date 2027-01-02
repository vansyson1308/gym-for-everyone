import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { Locale } from '@gfe/session';
import { I18nContext, STRINGS, type MessageKey } from './lib/i18n';
import { keepLocale, readLocale } from './lib/locale';
import { Guided, type GuidedParams } from './modes/Guided';
import { Preview, type PreviewParams } from './modes/Preview';
import { VideoScore } from './modes/VideoScore';
import { settle, useFocusKeeper } from './lib/touch';
import { voice } from './lib/voice';
import { UpdateBanner } from './components/UpdateBanner';
import { HistoryPage } from './components/HistoryPanel';
import { Home } from './pages/Home';
import { Lesson } from './pages/Lesson';
import { Licences } from './pages/Licences';
import { Privacy } from './pages/Privacy';
import { Sources } from './pages/Sources';
import { Terms } from './pages/Terms';
import { HealthGate } from './components/HealthGate';
import { EXERCISES } from './lib/content';
import { parseChallenge } from './lib/share/link';

const ROUTES = [
  'home',
  'preview',
  'train',
  'video',
  'learn',
  'history',
  'sources',
  'privacy',
  'terms',
  'licences',
] as const;
type Route = (typeof ROUTES)[number];
/** Old links: `#/camera` (R12) is the guided workout now. */
const ALIASES: Record<string, Route> = { 'camera': 'train', '': 'home' };

/** `#/route?key=value` */
export function parseHash(hash: string): { route: Route; q: URLSearchParams } {
  const h = hash.replace(/^#\/?/, '');
  const [path = '', query] = h.split('?');
  const route = (ROUTES as readonly string[]).includes(path)
    ? (path as Route)
    : (ALIASES[path] ?? 'home');
  return { route, q: new URLSearchParams(query ?? '') };
}
const readHash = () => window.location.hash;
/**
 * Read again after listening starts, which `useSyncExternalStore` does: with
 * an effect of our own, a link followed right after the first paint changed
 * the address and not the screen (seen on WebKit, R21).
 */
const onHash = (changed: () => void) => {
  const on = () => {
    settle();
    window.scrollTo(0, 0);
    changed();
  };
  window.addEventListener('hashchange', on);
  return () => window.removeEventListener('hashchange', on);
};

/** A number in the address; anything else is as if it were not there. */
const num = (q: URLSearchParams, k: string) => {
  const n = q.get(k) ? Number(q.get(k)) : Number.NaN;
  return Number.isFinite(n) ? n : undefined;
};

export function App() {
  const hash = useSyncExternalStore(onHash, readHash);
  const { route, q } = useMemo(() => parseHash(hash), [hash]);
  // A challenge link (`?c=squat-20x1`, MS-17 b): read once; anything that
  // does not parse is ignored and the home page shows as usual.
  const [challenge] = useState(() =>
    parseChallenge(
      new URLSearchParams(window.location.search).get('c'),
      EXERCISES
    )
  );
  // A link's own language first, then the one picked here before.
  const [locale, setLocale] = useState<Locale>(() => {
    const asked = q.get('lang');
    return asked === 'en' || asked === 'vi' ? asked : (readLocale() ?? 'vi');
  });
  useEffect(() => {
    document.documentElement.lang = locale;
    voice.setLocale(locale);
  }, [locale]);
  const mainRef = useRef<HTMLElement>(null);
  useFocusKeeper(mainRef);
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
    freeze: num(q, 'freeze'),
    end: q.get('end') === '0' ? false : undefined,
    rest: num(q, 'rest'),
    drive: q.get('drive') === '1',
  };
  const guided: GuidedParams = {
    exercise: q.get('exercise') ?? undefined,
    src: q.get('src') ?? undefined,
    sets: num(q, 'sets'),
    reps: num(q, 'reps'),
    hold: num(q, 'hold'),
    rest: num(q, 'rest'),
    drive: q.get('drive') === '1',
    go: q.get('go') === '1',
    c: q.get('c') ?? undefined,
    quick: q.get('quick') === '1',
    mode: q.get('mode') ?? undefined,
  };
  const nav: Array<[Route, MessageKey]> = [
    ['home', 'nav.home'],
    ['train', 'nav.train'],
    ['preview', 'nav.preview'],
    ['video', 'nav.video'],
  ];
  // The lesson and the history belong to training.
  const tab = route === 'learn' || route === 'history' ? 'train' : route;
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
          onClick={() => {
            const next = locale === 'vi' ? 'en' : 'vi';
            keepLocale(next);
            setLocale(next);
          }}
        >
          {t('language')}
        </button>
      </header>
      <nav className="tabs" aria-label="modes">
        {nav.map(([r, k]) => (
          <a
            key={r}
            href={r === 'home' ? '#/' : `#/${r}`}
            className={r === tab ? 'active' : ''}
            aria-current={r === route ? 'page' : undefined}
          >
            {t(k)}
          </a>
        ))}
      </nav>
      <main ref={mainRef} tabIndex={-1}>
        {route === 'preview' && <Preview key={q.toString()} params={preview} />}
        {route === 'home' && (
          <Home challenge={challenge} src={q.get('src') ?? undefined} />
        )}
        {route === 'train' && (
          // The health check before the first camera workout (R30): not for
          // the no-camera sample.
          <HealthGate
            key={q.toString()}
            camera={!guided.src?.startsWith('replay:')}
            quick={guided.quick === true}
          >
            <Guided params={guided} />
          </HealthGate>
        )}
        {route === 'video' && (
          <VideoScore
            params={{
              exercise: q.get('exercise') ?? undefined,
              delegate: q.get('delegate') === 'CPU' ? 'CPU' : undefined,
              fps: num(q, 'fps'),
            }}
          />
        )}
        {route === 'learn' && (
          <Lesson exercise={q.get('exercise') ?? 'squat'} />
        )}
        {route === 'history' && <HistoryPage />}
        {route === 'sources' && <Sources />}
        {route === 'privacy' && <Privacy />}
        {route === 'terms' && <Terms />}
        {route === 'licences' && <Licences />}
      </main>
      <UpdateBanner />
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
          <a
            href="#/terms"
            aria-current={route === 'terms' ? 'page' : undefined}
          >
            {t('nav.terms')}
          </a>
          <a
            href="#/licences"
            aria-current={route === 'licences' ? 'page' : undefined}
          >
            {t('nav.licences')}
          </a>
        </p>
      </footer>
    </I18nContext.Provider>
  );
}
