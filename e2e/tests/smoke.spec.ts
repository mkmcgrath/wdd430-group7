import { expect, test } from '@playwright/test';

test('home page loads', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle('KeyClashr');
  await expect(page.getByRole('heading', { level: 1, name: 'KeyClashr' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Practice solo' })).toBeVisible();
});

test('health check is ok', async ({ request }) => {
  const response = await request.get('/api/v1/health');

  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual({ status: 'ok' });
});
