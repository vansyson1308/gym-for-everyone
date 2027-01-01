/** "Nguồn dữ liệu": credits per docs/ASSET_LICENSES.md. */
import { useEffect, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { DOD_DISCLAIMER, DOD_DISCLAIMER_VI, isDvids } from '../lib/licences';
import { MUSCLE_SOURCES } from '../lib/muscles';
import { loadIndex, type PreviewSetInfo } from '../lib/preview';

/** Segment masses of packages/core/src/muscles/load.ts. */
const LOAD_SOURCE = {
  authors: 'de Leva P',
  year: 1996,
  title: "Adjustments to Zatsiorsky-Seluyanov's segment inertia parameters",
  journal: 'J Biomech 29:1223–1230',
  doi: '10.1016/0021-9290(95)00178-6',
};

const SOFTWARE: ReadonlyArray<{ name: string; license: string; url: string }> =
  [
    {
      name: 'MediaPipe Tasks Vision 0.10.32 (Pose Landmarker)',
      license: 'Apache-2.0',
      url: 'https://github.com/google-ai-edge/mediapipe',
    },
    {
      name: 'pose_landmarker_full.task (float16, v1)',
      license: 'Apache-2.0',
      url: 'https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js',
    },
    { name: 'React, React DOM', license: 'MIT', url: 'https://react.dev' },
    { name: 'Vite', license: 'MIT', url: 'https://vite.dev' },
    {
      name: 'athletics-tracking (knee exercise design D-053, reimplemented)',
      license: 'MIT',
      url: 'https://github.com/vansyson1308/athletics-tracking',
    },
    {
      name: 'Gym for Everyone (fork of react-native-nitro-pose-exercises)',
      license: 'MIT',
      url: 'https://github.com/vansyson1308/gym-for-everyone',
    },
  ];

export function Sources() {
  const { t, locale } = useI18n();
  const [sets, setSets] = useState<PreviewSetInfo[]>([]);
  useEffect(() => {
    loadIndex().then(setSets, () => setSets([]));
  }, []);
  return (
    <article className="page" data-testid="sources">
      <h2>{t('sources.title')}</h2>
      <p>{t('sources.intro')}</p>
      <table>
        <thead>
          <tr>
            <th>{t('sources.set')}</th>
            <th>{t('sources.author')}</th>
            <th>{t('sources.license')}</th>
          </tr>
        </thead>
        <tbody>
          {sets.map((s) => (
            <tr key={s.id}>
              <td>
                {s.title[locale]}
                <div className="muted small">{s.clip}</div>
              </td>
              <td>{s.source.author ?? '—'}</td>
              <td>
                {s.source.licensePage ? (
                  <a
                    href={s.source.licensePage}
                    rel="noreferrer noopener"
                    target="_blank"
                  >
                    {s.source.license ?? '—'}
                  </a>
                ) : (
                  (s.source.license ?? '—')
                )}
                {isDvids(s.source.licensePage) && (
                  // R31: DVIDS asks for this next to its visual information.
                  <div className="muted small" data-testid="dod-disclaimer">
                    {t('sources.dod')} <span lang="en">{DOD_DISCLAIMER}</span>
                    {locale === 'vi' && <> ({DOD_DISCLAIMER_VI})</>}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 id="muscles">{t('sources.muscles')}</h3>
      <p>{t('sources.musclesIntro')}</p>
      <ul data-testid="muscle-sources">
        {Object.entries(MUSCLE_SOURCES).map(([id, s]) => (
          <li key={id}>
            {s.authors} ({s.year}).{' '}
            {s.doi ? (
              <a
                href={`https://doi.org/${s.doi}`}
                rel="noreferrer noopener"
                target="_blank"
              >
                {s.title}
              </a>
            ) : (
              s.title
            )}
            . {s.journal}
          </li>
        ))}
      </ul>
      <p data-testid="load-source">
        {t('sources.load')} {LOAD_SOURCE.authors} ({LOAD_SOURCE.year}).{' '}
        <a
          href={`https://doi.org/${LOAD_SOURCE.doi}`}
          rel="noreferrer noopener"
          target="_blank"
        >
          {LOAD_SOURCE.title}
        </a>
        . {LOAD_SOURCE.journal}
      </p>
      <h3>{t('sources.software')}</h3>
      <p>
        <a href="#/licences" data-testid="sources-licences">
          {t('sources.licences')}
        </a>
      </p>
      <ul>
        {SOFTWARE.map((s) => (
          <li key={s.name}>
            <a href={s.url} rel="noreferrer noopener" target="_blank">
              {s.name}
            </a>{' '}
            — {s.license}
          </li>
        ))}
      </ul>
    </article>
  );
}
