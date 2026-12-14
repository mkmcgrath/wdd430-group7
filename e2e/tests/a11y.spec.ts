import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/players.js';

// §17.3 critical flow 6: an axe scan finds zero WCAG 2.1 A/AA violations (§16.3) on every page
// and on each phase of a duel.

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** Runs axe on the page as it is now and fails with a readable list of any violations. */
async function expectNoViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = violations.map(
    (v) =>
      `${v.id} (${v.impact ?? 'unknown'}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary).toEqual([]);
}

/** A username no earlier run has taken (the E2E database keeps its rows between runs). */
function uniqueUsername(): string {
  const stamp = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 6);
  return `a11y_${stamp}${random}`.slice(0, 20);
}

test.describe('pages', () => {
  test('home', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'KeyClashr' })).toBeVisible();
    await expectNoViolations(page);
  });

  test('practice, while typing a mistake', async ({ page }) => {
    await page.goto('/practice');
    await expect(page.getByLabel('Type the passage')).toBeFocused();
    await expectNoViolations(page);

    // The error state (red + underlined, aria-invalid) must also pass, e.g. colour contrast.
    const passage =
      (await page.locator('p:has([data-passage-visual]) > .sr-only').textContent()) ?? '';
    await page.keyboard.type(passage.charAt(0) === 'x' ? 'y' : 'x');
    await expect(page.getByLabel('Type the passage')).toHaveAttribute('aria-invalid', 'true');
    await expectNoViolations(page);
  });

  test('log in', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Log in' })).toBeVisible();
    await expectNoViolations(page);
  });

  test('sign up, with validation errors shown', async ({ page }) => {
    await page.goto('/register');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoViolations(page);

    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByLabel('Username')).toHaveAttribute('aria-invalid', 'true');
    await expectNoViolations(page);
  });

  test('not found', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoViolations(page);
  });

  test('stats, with a saved race and all charts drawn', async ({ page }) => {
    // Set up through the API: a new account (the cookie lands in this page's context) and one
    // saved practice result at a plausible 60 WPM.
    const username = uniqueUsername();
    const registered = await page.request.post('/api/v1/auth/register', {
      data: { username, email: `${username}@example.com`, password: 'a11y-password-123' },
    });
    expect(registered.status()).toBe(201);
    const passage: unknown = await (await page.request.get('/api/v1/passages/random')).json();
    if (
      typeof passage !== 'object' ||
      passage === null ||
      !('id' in passage) ||
      !('charCount' in passage) ||
      typeof passage.id !== 'string' ||
      typeof passage.charCount !== 'number'
    ) {
      throw new Error('Unexpected passage response');
    }
    const durationMs = Math.round((passage.charCount / 5 / 60) * 60_000);
    const saved = await page.request.post('/api/v1/practice-results', {
      data: {
        passageId: passage.id,
        durationMs,
        totalKeystrokes: passage.charCount + 2,
        errorKeystrokes: 2,
        wpmSamples: [{ t: durationMs / 1000, wpm: 60 }],
      },
    });
    expect(saved.status()).toBe(201);

    await page.goto('/stats');
    await expect(page.getByRole('heading', { level: 1, name: 'Your stats' })).toBeVisible();
    // Charts draw once scrolled into view (T-C-5), so bring each one on screen first. With no
    // duels, the outcome chart shows a "No duels in this range" message instead.
    for (const name of ['WPM per race', 'Accuracy per race']) {
      const chart = page.getByRole('figure', { name });
      await chart.scrollIntoViewIfNeeded();
      await expect(chart.locator('.recharts-surface').first()).toBeVisible();
    }
    await expect(page.getByText('No duels in this range.')).toBeVisible();
    await page.getByRole('region', { name: 'Race history table' }).scrollIntoViewIfNeeded();
    await expectNoViolations(page);

    // The table alternative too (FR-STATS-7).
    const trend = page.getByRole('figure', { name: 'WPM per race' });
    await trend.getByRole('button', { name: 'View as table' }).click();
    await expect(trend.getByRole('table')).toBeVisible();
    await expectNoViolations(page);
  });
});

test('duel: lobby, race and results', async ({ playerA, playerB }) => {
  // Nobody finishes: the race ends at the E2E time cap (RACE_TIME_CAP_MS = 20 s).
  test.setTimeout(90_000);

  await playerA.goto('/');
  await playerA.getByLabel('Nickname').fill('axe_alice');
  await playerA.getByRole('button', { name: 'Create a race' }).click();
  await expect(playerA).toHaveURL(/\/r\/[A-Z0-9]{6}$/);

  await playerB.goto(new URL(playerA.url()).pathname);
  await playerB.getByLabel('Nickname').fill('axe_bob');
  await playerB.getByRole('button', { name: 'Join race' }).click();

  // Lobby: both seats filled, ready toggles shown.
  const readyA = playerA.getByRole('button', { name: 'Ready' });
  await expect(readyA).toBeEnabled();
  await expectNoViolations(playerA);

  await readyA.click();
  await playerB.getByRole('button', { name: 'Ready' }).click();

  // Race view, with the opponent's progress moving.
  const field = playerA.getByLabel('Type the passage');
  await expect(field).toBeEnabled();
  await expect(field).toBeFocused();
  const passage =
    (await playerA.locator('p:has([data-passage-visual]) > .sr-only').textContent()) ?? '';
  await playerA.keyboard.type(passage.slice(0, 12), { delay: 80 });
  await expectNoViolations(playerA);

  // Results, after the time cap.
  await expect(playerA.getByRole('table', { name: 'Race results' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(playerA.locator('.recharts-surface').first()).toBeVisible();
  await expectNoViolations(playerA);
});
