/**
 * `public/licenses.txt` (R31): the third-party components of the app and
 * the full licence texts, in plain text, for the web app and for the
 * Android package to reuse. Written by `scripts/legal-pages.ts`; a unit
 * test checks the committed file is exactly this output.
 */
import {
  APP_LICENCE,
  CC_BY_4_LEGALCODE,
  CC_BY_4_URL,
  COMPONENTS,
  DOD_DISCLAIMER,
  LICENCE_NAMES,
  LICENCE_ORDER,
  LICENCE_SUMMARY,
  type LicenceId,
} from './licences';
import { APACHE_2_TEXT, MIT_TEXT } from './licenceTexts';

const RULE = '='.repeat(72);
const rule = (title: string) => ['', RULE, title, RULE, ''];

function licenceText(id: LicenceId): string[] {
  switch (id) {
    case 'MIT':
      return [MIT_TEXT.trimEnd()];
    case 'Apache-2.0':
      return [APACHE_2_TEXT.trimEnd()];
    case 'CC-BY-4.0':
      return [
        `Summary: ${LICENCE_SUMMARY['CC-BY-4.0'].en}`,
        `Tóm tắt: ${LICENCE_SUMMARY['CC-BY-4.0'].vi}`,
        '',
        `Licence deed: ${CC_BY_4_URL}`,
        `Full legal code: ${CC_BY_4_LEGALCODE}`,
      ];
    case 'PD-USGov':
      return [
        LICENCE_SUMMARY['PD-USGov'].en,
        LICENCE_SUMMARY['PD-USGov'].vi,
        '',
        DOD_DISCLAIMER,
      ];
  }
}

export function licencesTxt(): string {
  const out: string[] = [
    'Gym for Everyone: third-party licences / Giấy phép của bên thứ ba',
    '',
    'Generated from apps/web-demo/src/lib/licences.ts by',
    '`yarn workspace @gfe/web-demo legal`. Do not edit by hand.',
    '',
    `${APP_LICENCE.name} is licensed under the MIT License (text below).`,
    ...APP_LICENCE.copyright,
    APP_LICENCE.url,
    '',
    'The app includes the components below. Each licence text is given once,',
    'at the end, and applies to every component that names it.',
  ];
  out.push(...rule('Components'));
  COMPONENTS.forEach((c, i) => {
    out.push(`${i + 1}. ${c.name}${c.version ? ` ${c.version}` : ''}`);
    if (c.npm) out.push(`   npm: ${c.npm}${c.version ? `@${c.version}` : ''}`);
    out.push(`   Licence: ${LICENCE_NAMES[c.licence]} (${c.licence})`);
    const who =
      c.licence === 'PD-USGov'
        ? 'Author: '
        : c.licence === 'CC-BY-4.0'
          ? 'Authors: '
          : '';
    out.push(`   ${who}${c.copyright}`);
    out.push(`   ${c.url}`);
    out.push(`   Ships: ${c.ships.en}`);
    if (c.licence === 'PD-USGov') out.push(`   ${DOD_DISCLAIMER}`);
    out.push('');
  });
  out.push(...rule('NOTICE files'));
  for (const c of COMPONENTS.filter((x) => x.notice)) {
    out.push(`--- ${c.name} ---`, '', c.notice!, '');
  }
  out.push(...rule('Licence texts'));
  for (const id of LICENCE_ORDER) {
    out.push(`--- ${LICENCE_NAMES[id]} (${id}) ---`, '');
    out.push(...licenceText(id), '');
  }
  return `${out.join('\n').trimEnd()}\n`;
}
