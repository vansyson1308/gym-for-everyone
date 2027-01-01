/**
 * The static copies of the privacy policy and the terms (R30):
 * `public/privacy.html` and `public/terms.html`, stable addresses for store
 * listings. Self-contained: styles inline, no script, no request to any
 * file, and a CSP that allows nothing else. Both languages in one file,
 * Vietnamese first. Written by `scripts/legal-pages.ts`; a unit test checks
 * that the files in `public/` are exactly this output.
 */
import type { Locale } from '@gfe/session';
import {
  DISCLAIMER,
  ISSUES_URL,
  legalDate,
  PRIVACY,
  TERMS,
  type LegalDoc,
  type LegalLinkTo,
} from './legal';

export type LegalKind = 'privacy' | 'terms';
export const LEGAL_DOCS: Record<LegalKind, Record<Locale, LegalDoc>> = {
  privacy: PRIVACY,
  terms: TERMS,
};

/** From a static file next to index.html. */
export const STATIC_HREF: Record<LegalLinkTo, string> = {
  privacy: './privacy.html',
  terms: './terms.html',
  sources: './#/sources',
  // Plain text: opens without the app's script.
  licences: './licenses.txt',
  issues: ISSUES_URL,
  app: './',
};

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const CSP =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

const STYLE = [
  'body{margin:0;background:#0b1220;color:#e8edf5;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif}',
  'main{max-width:760px;margin:0 auto;padding:16px}',
  'a{color:#7cc4ff}',
  'h1{font-size:1.5rem;margin:.5em 0}',
  'h2{font-size:1.2rem;margin:1.2em 0 .4em}',
  '.note{border-left:4px solid #f5b83d;background:#16203a;padding:8px 12px;border-radius:8px}',
  '.muted{color:#a9b4c6;font-size:.875rem}',
  'hr{border:0;border-top:1px solid #2a3550;margin:32px 0}',
  'nav a{display:inline-block;min-height:48px;line-height:48px;margin-right:16px}',
].join('');

function section(doc: LegalDoc, locale: Locale, kind: LegalKind): string {
  const d = DISCLAIMER[locale];
  const out: string[] = [];
  out.push(`<section lang="${locale}" id="${locale}">`);
  out.push(`<h1>${esc(doc.title)}</h1>`);
  out.push(
    `<p class="muted">${esc(doc.updatedLabel)}: ${esc(legalDate(locale))}</p>`
  );
  out.push(`<p>${esc(doc.intro)}</p>`);
  out.push(`<div class="note"><h2>${esc(d.title)}</h2><ul>`);
  for (const p of d.points) out.push(`<li>${esc(p)}</li>`);
  out.push('</ul></div>');
  for (const s of doc.sections) {
    out.push(`<h2 id="${locale}-${s.id}">${esc(s.h)}</h2>`);
    for (const p of s.p ?? []) out.push(`<p>${esc(p)}</p>`);
    if (s.list) {
      out.push('<ul>');
      for (const li of s.list) out.push(`<li>${esc(li)}</li>`);
      out.push('</ul>');
    }
    for (const l of s.links ?? []) {
      // The in-app privacy page holds the delete button.
      const href =
        l.to === 'privacy' && kind === 'privacy'
          ? './#/privacy'
          : STATIC_HREF[l.to];
      out.push(`<p><a href="${esc(href)}">${esc(l.text)}</a></p>`);
    }
  }
  out.push('</section>');
  return out.join('\n');
}

export function legalHtml(kind: LegalKind): string {
  const docs = LEGAL_DOCS[kind];
  const other: LegalKind = kind === 'privacy' ? 'terms' : 'privacy';
  return [
    '<!doctype html>',
    '<html lang="vi">',
    '<head>',
    '<meta charset="UTF-8" />',
    `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<title>${esc(`${docs.vi.title} · ${docs.en.title} — Gym for Everyone`)}</title>`,
    `<style>${STYLE}</style>`,
    '</head>',
    '<body>',
    '<main>',
    '<nav>',
    `<a href="./">Gym for Everyone</a>`,
    `<a href="#en" lang="en">English</a>`,
    `<a href="${STATIC_HREF[other]}">${esc(LEGAL_DOCS[other].vi.title)}</a>`,
    '</nav>',
    section(docs.vi, 'vi', kind),
    '<hr />',
    section(docs.en, 'en', kind),
    '</main>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
