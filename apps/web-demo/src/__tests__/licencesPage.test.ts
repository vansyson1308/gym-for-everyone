/**
 * R31: the Licences page as rendered (React on Node), in both languages:
 * every runtime dependency of the app with its version, each licence text
 * once, and the links to it from the Sources and Terms pages.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { Locale } from '@gfe/session';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nContext, STRINGS } from '../lib/i18n';
import { COMPONENTS, DOD_DISCLAIMER, VIENEU_NOTICE } from '../lib/licences';
import { Licences } from '../pages/Licences';
import { Sources } from '../pages/Sources';
import { Terms } from '../pages/Terms';

const APP = path.resolve(__dirname, '../..');
const deps = Object.entries(
  (
    JSON.parse(readFileSync(path.join(APP, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    }
  ).dependencies
);

function render(el: ReactElement, locale: Locale): string {
  return renderToStaticMarkup(
    createElement(
      I18nContext.Provider,
      { value: { locale, t: (k) => STRINGS[locale][k] } },
      el
    )
  );
}
/** The page's text, entities decoded the way the markup writes them. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const count = (hay: string, needle: string) => hay.split(needle).length - 1;

describe('licences page (R31)', () => {
  for (const locale of ['vi', 'en'] as const) {
    it(`lists every runtime dependency and component (${locale})`, () => {
      const html = render(createElement(Licences), locale);
      const t = text(html);
      expect(t).toContain(STRINGS[locale]['licences.title']);
      for (const [name, version] of deps) {
        const c = COMPONENTS.find((x) => x.npm === name)!;
        expect(html).toContain(`data-testid="licence-${c.id}"`);
        expect(t).toContain(name);
        expect(t).toContain(version);
      }
      for (const c of COMPONENTS) expect(t).toContain(c.copyright);
    });

    it(`shows each licence text once, the NOTICE and the DoD disclaimer (${locale})`, () => {
      const t = text(render(createElement(Licences), locale));
      expect(count(t, 'Permission is hereby granted')).toBe(1);
      expect(count(t, 'TERMS AND CONDITIONS FOR USE, REPRODUCTION')).toBe(1);
      expect(t).toContain('END OF TERMS AND CONDITIONS');
      expect(t).toContain(VIENEU_NOTICE);
      expect(t).toContain(DOD_DISCLAIMER);
    });

    it(`is linked from the Sources and Terms pages (${locale})`, () => {
      expect(render(createElement(Sources), locale)).toContain(
        'href="#/licences"'
      );
      expect(render(createElement(Terms), locale)).toContain(
        'href="#/licences"'
      );
    });
  }
});
