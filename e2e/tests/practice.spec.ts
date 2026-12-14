import { expect, test } from '@playwright/test';

// §17.3 critical flow 1: guest solo practice, including the WPM chart (T-C-1).
test('guest types a passage and sees the results', async ({ page }) => {
  await page.goto('/practice');
  await expect(page).toHaveTitle('Practice · KeyClashr');

  const field = page.getByLabel('Type the passage');
  await expect(field).toBeFocused();

  // The passage's plain-text copy for screen readers (NFR-A11Y-5).
  const passage =
    (await page.locator('p:has([data-passage-visual]) > .sr-only').textContent()) ?? '';
  expect(passage.length).toBeGreaterThan(0);

  await expect(page.getByText('The timer starts when you type the first character.')).toBeVisible();
  // Word at a time (§7.1): a space commits each word; the last word completes the passage.
  // Allow a periodic WPM sample before the final sample so the chart has a line to draw.
  await page.keyboard.type(passage, { delay: 15 });

  await expect(page.getByRole('heading', { level: 2, name: 'Finished!' })).toBeFocused();
  await expect(page.getByText('Accuracy', { exact: true })).toBeVisible();
  await expect(page.getByText('100.0%')).toBeVisible();
  await expect(page.getByText('Log in or create an account to save your results.')).toBeVisible();

  // WPM-over-time chart (FR-SOLO-4): Recharts arrives in its own lazy chunk and draws a line.
  const chart = page.getByRole('figure', { name: 'WPM over time' });
  await expect(chart.locator('.recharts-line-curve')).toHaveCount(1);
  await expect(chart.getByText(/^You peaked at \d+ WPM/)).toBeVisible();
  await chart.getByRole('button', { name: 'View as table' }).click();
  await expect(chart.getByRole('table', { name: 'WPM over time' })).toBeVisible();
  await expect(chart.getByRole('columnheader', { name: 'You WPM' })).toBeVisible();

  await page.getByRole('button', { name: 'Try another passage' }).click();
  await expect(page.getByLabel('Type the passage')).toBeFocused();
  const next = (await page.locator('p:has([data-passage-visual]) > .sr-only').textContent()) ?? '';
  expect(next).not.toBe(passage);
});

test('typing a wrong character must be fixed before progress moves (flow 7)', async ({ page }) => {
  await page.goto('/practice');
  const field = page.getByLabel('Type the passage');
  await expect(field).toBeFocused();
  const passage =
    (await page.locator('p:has([data-passage-visual]) > .sr-only').textContent()) ?? '';
  const first = passage.charAt(0);
  const wrong = first === 'x' ? 'y' : 'x';
  const progress = page.getByRole('progressbar', { name: 'Progress' });

  await page.keyboard.type(wrong);
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Correct the mistake before continuing.')).toBeVisible();
  await expect(progress).toHaveAttribute('aria-valuenow', '0');

  await page.keyboard.press('Backspace');
  // Progress is a whole percent: 1 char of a 400-char passage rounds to 0, so type 3 (≥ 0.75%).
  await page.keyboard.type(passage.slice(0, 3));
  await expect(field).not.toHaveAttribute('aria-invalid', 'true');
  await expect(progress).not.toHaveAttribute('aria-valuenow', '0');

  // FR-SOLO-7: Esc resets the passage.
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Type the passage')).toHaveValue('');
  await expect(progress).toHaveAttribute('aria-valuenow', '0');
});
