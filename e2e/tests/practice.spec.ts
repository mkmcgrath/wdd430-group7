import { expect, test } from '@playwright/test';

// §17.3 critical flow 1: guest solo practice. The WPM chart check joins this test with T-C-1.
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
  await page.keyboard.type(passage, { delay: 5 });

  await expect(page.getByRole('heading', { level: 2, name: 'Finished!' })).toBeFocused();
  await expect(page.getByText('Accuracy', { exact: true })).toBeVisible();
  await expect(page.getByText('100.0%')).toBeVisible();
  await expect(page.getByText('Log in or create an account to save your results.')).toBeVisible();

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
