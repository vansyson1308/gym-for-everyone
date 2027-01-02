/**
 * The health check before the first camera workout (R30): answered here the
 * way a person with nothing to report would, or with the given "yes"
 * answers and the tick that follows them.
 */
import { expect, type Page } from '@playwright/test';
import { HEALTH_QUESTIONS, type HealthQuestion } from '../src/lib/healthCheck';

export async function passHealthCheck(
  page: Page,
  yes: readonly HealthQuestion[] = []
): Promise<void> {
  const check = page.getByTestId('health-check');
  await expect(check).toBeVisible();
  for (const q of HEALTH_QUESTIONS)
    await page
      .getByTestId(`health-${q}-${yes.includes(q) ? 'yes' : 'no'}`)
      .check();
  if (yes.length > 0) await page.getByTestId('health-accept').check();
  await page.getByTestId('health-continue').click();
  await expect(check).toHaveCount(0);
}
