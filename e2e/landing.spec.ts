/**
 * The public landing page: it loads without an account, makes no failing requests, and leads to sign-up.
 */
import { expect, test } from '@playwright/test';

test('landing page loads for visitors and leads to sign-up', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /grant access/i })).toBeVisible();
  for (const name of [
    'How it works',
    'Ways to deliver',
    'Roles',
    'Lifecycle',
    'Organization',
    'Security',
  ]) {
    await expect(page.getByRole('banner').getByRole('link', { name })).toBeVisible();
  }

  // Role picker changes what is shown.
  await page.getByRole('radio', { name: 'Employee' }).check({ force: true });
  await expect(page.getByText('Cannot review, revoke or change anything')).toBeVisible();

  // Checked before leaving: the sign-up page's own "not signed in" lookup is not the landing page's.
  expect(problems).toEqual([]);

  await page.getByRole('link', { name: 'Create a workspace' }).first().click();
  await expect(page).toHaveURL(/\/signup$/);
});

test('unknown addresses go to the landing page', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page).toHaveURL(/\/$/);
});
