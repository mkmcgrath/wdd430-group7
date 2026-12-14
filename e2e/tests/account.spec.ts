import { expect, test, type Page } from '@playwright/test';

/** A username no earlier run has taken (the E2E database keeps its rows between runs). */
function uniqueUsername(): string {
  const stamp = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 6);
  return `e2e_${stamp}${random}`.slice(0, 20);
}

/**
 * Reads the passage from its screen-reader copy and types it in full (word at a time, §7.1).
 * 60 ms a key is about 200 WPM: under the server's 250 WPM plausibility cap, so the result saves.
 */
async function typePassage(page: Page): Promise<void> {
  const field = page.getByLabel('Type the passage');
  await expect(field).toBeFocused();
  const passage =
    (await page.locator('p:has([data-passage-visual]) > .sr-only').textContent()) ?? '';
  expect(passage.length).toBeGreaterThan(0);
  await page.keyboard.type(passage, { delay: 60 });
}

// §17.3 critical flow 3: register → solo practice → result saved → /stats shows 1 race and the
// chart → history row links to /races/:id → log out → /stats redirects to login.
test('account flow: a saved practice race shows up in stats and history', async ({ page }) => {
  // Typing a passage of up to 400 characters at a plausible speed takes up to ~25 s.
  test.setTimeout(90_000);
  const username = uniqueUsername();
  const password = 'e2e-password-123';

  // Register (FR-AUTH-1, -2). Success logs in and leaves the register page.
  await page.goto('/register');
  await expect(page).toHaveTitle('Sign up · KeyClashr');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Email').fill(`${username}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).not.toHaveURL(/\/register/);
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByText(username, { exact: true }),
  ).toBeVisible();

  // A new account starts with an empty stats page (FR-STATS-8).
  await page.goto('/stats');
  await expect(page.getByRole('heading', { level: 1, name: 'Your stats' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Practice solo' }).first()).toBeVisible();

  // Solo practice is saved for a logged-in user (FR-SOLO-5).
  await page.goto('/practice');
  await typePassage(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Finished!' })).toBeFocused();
  await expect(page.getByText('Saved to your stats!')).toBeVisible();

  // Stats: one race, its WPM in the summary, and the trend chart drawn, with its table view (FR-STATS-1, -2, -7).
  await page.goto('/stats');
  const totalRaces = page.locator('dt', { hasText: 'Total races' }).locator('xpath=..');
  await expect(totalRaces.locator('dd')).toHaveText('1');
  const trend = page.getByRole('figure', { name: 'WPM per race' });
  await trend.scrollIntoViewIfNeeded();
  await expect(trend.locator('.recharts-line-dots circle').first()).toBeVisible();
  await trend.getByRole('button', { name: 'View as table' }).click();
  await expect(trend.getByRole('table', { name: 'WPM per race' })).toBeVisible();

  // History: the one row links to the saved race page (FR-STATS-6, FR-SAVED-1).
  const history = page.getByRole('region', { name: 'Race history table' });
  await history.scrollIntoViewIfNeeded();
  const rows = history.getByRole('row');
  await expect(rows).toHaveCount(2); // header + 1 race
  await rows.nth(1).getByRole('link').click();
  await expect(page).toHaveURL(/\/races\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Race result' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Solo practice' })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: username })).toBeVisible();

  // Log out → /stats is for registered users only, so it redirects to login (FR-AUTH-4, -6).
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
  await page.goto('/stats');
  await expect(page).toHaveURL(/\/login\?next=%2Fstats$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Log in' })).toBeVisible();
});
