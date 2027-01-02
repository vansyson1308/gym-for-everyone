/** A privacy policy or terms page in the app, from `lib/legal.ts` (R30). */
import type { ReactNode } from 'react';
import {
  ISSUES_URL,
  legalDate,
  type LegalDoc,
  type LegalLinkTo,
} from '../lib/legal';
import { useI18n } from '../lib/i18n';
import { Disclaimer } from './Disclaimer';

const HREF: Record<LegalLinkTo, string> = {
  privacy: '#/privacy',
  terms: '#/terms',
  sources: '#/sources',
  licences: '#/licences',
  issues: ISSUES_URL,
  app: '#/',
};

export function LegalDocView({
  doc,
  self,
  testId,
  after = {},
}: {
  doc: LegalDoc;
  /** This page: a link to it is left out. */
  self: LegalLinkTo;
  testId: string;
  /** Shown after the section with that id (the delete button). */
  after?: Readonly<Record<string, ReactNode>>;
}) {
  const { locale } = useI18n();
  return (
    <article className="page legal" data-testid={testId}>
      <h2>{doc.title}</h2>
      <p className="muted small" data-testid={`${testId}-updated`}>
        {doc.updatedLabel}: {legalDate(locale)}
      </p>
      <p>{doc.intro}</p>
      <Disclaimer />
      {doc.sections.map((s) => (
        <section key={s.id} id={`${testId}-${s.id}`}>
          <h3>{s.h}</h3>
          {s.p?.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {s.list && (
            <ul>
              {s.list.map((li) => (
                <li key={li}>{li}</li>
              ))}
            </ul>
          )}
          {s.links
            ?.filter((l) => l.to !== self)
            .map((l) => (
              <p key={l.to}>
                {l.to === 'issues' ? (
                  <a
                    href={HREF[l.to]}
                    rel="noreferrer noopener"
                    target="_blank"
                  >
                    {l.text}
                  </a>
                ) : (
                  <a href={HREF[l.to]}>{l.text}</a>
                )}
              </p>
            ))}
          {after[s.id]}
        </section>
      ))}
    </article>
  );
}
