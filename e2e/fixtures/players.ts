import { test as base, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * Player fixtures for multiplayer flows (§17.3 flows 2, 4, 5).
 *
 * Each player gets its own browser context, so cookies, storage and sockets are separate, like
 * two different people. Contexts are closed after the test.
 *
 * ```ts
 * import { test, expect } from '../fixtures/players';
 *
 * test('A beats B', async ({ playerA, playerB }) => { ... });
 * test('room is full', async ({ playerA, playerB, newPlayer }) => {
 *   const playerC = await newPlayer();
 * });
 * ```
 */
interface PlayerFixtures {
  playerA: Page;
  playerB: Page;
  /** Opens another isolated player, e.g. a third browser joining a full room. */
  newPlayer: () => Promise<Page>;
}

async function openPlayer(
  browser: Browser,
  contexts: BrowserContext[],
  baseURL: string | undefined,
): Promise<Page> {
  const context = await browser.newContext({ baseURL });
  contexts.push(context);
  return context.newPage();
}

export const test = base.extend<PlayerFixtures & { playerContexts: BrowserContext[] }>({
  // Playwright reads fixture dependencies from the destructured first argument, so it must be a pattern.
  // eslint-disable-next-line no-empty-pattern
  playerContexts: async ({}, use) => {
    const contexts: BrowserContext[] = [];
    await use(contexts);
    await Promise.all(contexts.map((context) => context.close()));
  },
  playerA: async ({ browser, playerContexts, baseURL }, use) => {
    await use(await openPlayer(browser, playerContexts, baseURL));
  },
  playerB: async ({ browser, playerContexts, baseURL }, use) => {
    await use(await openPlayer(browser, playerContexts, baseURL));
  },
  newPlayer: async ({ browser, playerContexts, baseURL }, use) => {
    await use(() => openPlayer(browser, playerContexts, baseURL));
  },
});

export { expect } from '@playwright/test';
