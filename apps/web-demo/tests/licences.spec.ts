/**
 * R31: the Licences page (`#/licences`) in Vietnamese and English, reached
 * from the Sources page, the Terms page and the footer; the DVIDS
 * disclaimer next to its credit; and the plain-text copy licenses.txt.
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const deps = Object.entries(
  (
    JSON.parse(readFileSync(path.resolve(HERE, '../package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    }
  ).dependencies
);
const DOD =
  'The appearance of U.S. Department of War (DoW) visual information does not imply or constitute DoW endorsement.';

for (const [lang, title, sources] of [
  ['vi', 'Giấy phép', 'Nguồn dữ liệu'],
  ['en', 'Licences', 'Data sources'],
] as const) {
  test(`licences page in ${lang}, reached from Sources`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`./#/sources?lang=${lang}`);
    const s = page.getByTestId('sources');
    await expect(s.getByRole('heading', { level: 2 })).toHaveText(sources);
    // The DVIDS credit carries its disclaimer.
    await expect(s.getByTestId('dod-disclaimer')).toContainText(DOD);
    await s.getByTestId('sources-licences').click();
    await expect(page).toHaveURL(/#\/licences$/);
    const l = page.getByTestId('licences');
    await expect(l.getByRole('heading', { level: 2 })).toHaveText(title);
    for (const [name, version] of deps) {
      await expect(l).toContainText(name);
      await expect(l).toContainText(version);
    }
    await expect(l.getByTestId('licence-upstream')).toContainText(
      'Copyright (c) 2026 Gautham495'
    );
    await expect(l.getByTestId('licence-vieneu')).toContainText('Minh Quân');
    await expect(l.getByTestId('licence-text-MIT')).toContainText(
      'Permission is hereby granted'
    );
    await expect(l.getByTestId('licence-text-Apache-2.0')).toContainText(
      'END OF TERMS AND CONDITIONS'
    );
    await expect(l.getByTestId('licence-text-CC-BY-4.0')).toBeVisible();
    await expect(l.getByTestId('licences-dod')).toContainText(DOD);
    await expect(l.getByTestId('licence-notice')).toContainText('VieNeu-TTS');
    expect(errors).toEqual([]);
  });
}

test('licences: linked from the footer and the terms', async ({ page }) => {
  await page.goto('./');
  await expect(
    page.locator('footer .footLinks').getByRole('link', { name: 'Giấy phép' })
  ).toHaveAttribute('href', '#/licences');
  await page.goto('./#/terms');
  await page.getByTestId('terms').locator('a[href="#/licences"]').click();
  await expect(page.getByTestId('licences')).toBeVisible();
});

test('licenses.txt is served, with the full texts', async ({ page }) => {
  const res = await page.request.get('./licenses.txt');
  expect(res.ok()).toBe(true);
  const body = await res.text();
  for (const [name, version] of deps)
    expect(body).toContain(`npm: ${name}@${version}`);
  expect(body).toContain('END OF TERMS AND CONDITIONS');
  expect(body).toContain('Permission is hereby granted');
  expect(body).toContain(DOD);
  // The link on the page opens the same file.
  await page.goto('./#/licences');
  await expect(page.getByTestId('licences-txt')).toHaveAttribute(
    'href',
    './licenses.txt'
  );
});
