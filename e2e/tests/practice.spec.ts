import { expect, test } from '@playwright/test';
import { readPassage } from '../fixtures/passage.js';

// §17.3 critical flow 1: guest solo practice, including the WPM chart (T-C-1).
test('guest types a passage and sees the results', async ({ page }) => {
  await page.goto('/practice');
  await expect(page).toHaveTitle('Practice · KeyClashr');

  const field = page.getByLabel('Type the passage');
  await expect(field).toBeFocused();

  const passage = await readPassage(page);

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
  expect(await readPassage(page)).not.toBe(passage);
});

test('typing a wrong character must be fixed before progress moves (flow 7)', async ({ page }) => {
  await page.goto('/practice');
  const field = page.getByLabel('Type the passage');
  await expect(field).toBeFocused();
  const passage = await readPassage(page);
  const first = passage.charAt(0);
  const wrong = first === 'x' ? 'y' : 'x';
  const progress = page.getByRole('progressbar', { name: 'Progress' });
  const errorGlyphs = page.locator('[data-passage-visual] [data-state="error"]');
  const errorHint = page.getByText('Correct the mistake before continuing.');

  await expect(progress).toHaveAttribute('aria-valuenow', '0');
  await page.keyboard.type(wrong);
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(errorHint).toBeVisible();
  await expect(errorGlyphs).toHaveText(first);
  await expect(progress).toHaveAttribute('aria-valuenow', '0');

  await page.keyboard.press('Backspace');
  await expect(field).toHaveValue('');
  await expect(errorHint).toBeHidden();
  await expect(progress).toHaveAttribute('aria-valuenow', '0');

  // Progress is a whole percent: 1 char of a 400-char passage rounds to 0, so type 3 (≥ 0.75%).
  await page.keyboard.type(passage.slice(0, 3));
  await expect(field).not.toHaveAttribute('aria-invalid', 'true');
  await expect(progress).toHaveAttribute('aria-valuenow', String(Math.round(300 / passage.length)));

  // FR-SOLO-7: Esc resets the passage.
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Type the passage')).toHaveValue('');
  await expect(progress).toHaveAttribute('aria-valuenow', '0');
});
