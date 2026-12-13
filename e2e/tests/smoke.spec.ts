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

test('pages load without CSP violations (NFR-SEC-4, NFR-PERF-1)', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.text().startsWith('CSP violation:')) violations.push(message.text());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.warn(`CSP violation: ${event.violatedDirective} blocked ${event.blockedURI}`);
    });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'KeyClashr' })).toBeVisible();
  // Practice parses a passage from the API, which is where Zod would try `new Function`.
  await page.goto('/practice');
  await expect(page.getByLabel('Type the passage')).toBeVisible();

  expect(violations).toEqual([]);
});
