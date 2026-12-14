import { expect, type Page } from '@playwright/test';

export async function readPassage(page: Page): Promise<string> {
  // Read the plain-text copy exposed to screen readers (NFR-A11Y-5).
  const passage =
    (await page.locator('p:has([data-passage-visual]) > .sr-only').textContent()) ?? '';
  expect(passage).toMatch(/\S/);
  return passage;
}
