import { setTimeout as delay } from 'node:timers/promises';
import type { Page } from '@playwright/test';
import { readPassage } from '../fixtures/passage.js';
import { expect, test } from '../fixtures/players.js';

const HOST = 'RacerA';
const GUEST = 'RacerB';
const HOST_PACE_MS = 46;
const GUEST_PACE_MS = 48;

async function createRoom(host: Page): Promise<void> {
  await host.goto('/');
  await host.getByLabel('Nickname').fill(HOST);
  await host.getByRole('button', { name: 'Create a race' }).click();
  await expect(host.getByRole('heading', { name: 'Invite a friend' })).toBeVisible();
}

async function joinRoom(player: Page, invite: string, nickname: string): Promise<void> {
  await player.goto(invite);
  await player.getByLabel('Nickname').fill(nickname);
  await player.getByRole('button', { name: 'Join race' }).click();
}

async function startRace(host: Page, guest: Page): Promise<void> {
  const hostReady = host.getByRole('button', { name: 'Ready', exact: true });
  await hostReady.click();
  await expect(hostReady).toHaveAttribute('aria-pressed', 'true');
  await guest.getByRole('button', { name: 'Ready', exact: true }).click();
  await Promise.all(
    [host, guest].map((player) => expect(player.getByLabel('Type the passage')).toBeFocused()),
  );
}

async function typeAtPace(page: Page, passage: string, msPerChar: number): Promise<void> {
  const start = performance.now();
  const chunkSize = 10;

  // At 250 WPM the server expects 48 ms per character and allows 1 s of tolerance.
  // Schedule small bursts against elapsed time so keyboard round trips fit within the 20 s race cap.
  for (let offset = 0; offset < passage.length; offset += chunkSize) {
    const end = Math.min(offset + chunkSize, passage.length);
    const remaining = end * msPerChar - (performance.now() - start);
    if (remaining > 0) await delay(remaining);
    await page.keyboard.type(passage.slice(offset, end));
  }
}

test('both racers see the faster player win and the WPM chart (flow 2)', async ({
  playerA,
  playerB,
}) => {
  await createRoom(playerA);
  await playerA.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await playerA.getByRole('button', { name: 'Copy invite link' }).click();
  await expect(playerA.getByText('Link copied', { exact: true })).toBeVisible();
  const invite = await playerA.evaluate(() => navigator.clipboard.readText());
  expect(invite).toBe(playerA.url());

  await joinRoom(playerB, invite, GUEST);
  await startRace(playerA, playerB);
  const [passageA, passageB] = await Promise.all([readPassage(playerA), readPassage(playerB)]);
  expect(passageB).toBe(passageA);
  await Promise.all([
    typeAtPace(playerA, passageA, HOST_PACE_MS),
    typeAtPace(playerB, passageB, GUEST_PACE_MS),
  ]);

  for (const player of [playerA, playerB]) {
    const results = player.getByRole('table', { name: 'Race results' });
    const winner = results.getByRole('row', { name: /RacerA/ });
    const runnerUp = results.getByRole('row', { name: /RacerB/ });
    await expect(winner.getByRole('cell', { name: 'Win', exact: true })).toBeVisible();
    await expect(winner.getByRole('cell', { name: 'Finished', exact: true })).toBeVisible();
    await expect(runnerUp.getByRole('cell', { name: 'Loss', exact: true })).toBeVisible();
    await expect(runnerUp.getByRole('cell', { name: 'Finished', exact: true })).toBeVisible();

    const chart = player.getByRole('figure', { name: 'WPM over time' });
    await expect(chart).toBeVisible();
    await expect(chart.locator('.recharts-line-curve')).toHaveCount(2);
  }
});

test('a room code that does not exist shows a join error (flow 4)', async ({ page }) => {
  // Use a well-formed code so the join reaches the server.
  await joinRoom(page, '/r/AAAAAA', GUEST);
  const error = page.getByRole('alert').filter({ hasText: "Can't join this race" });
  await expect(error.getByText("This room doesn't exist or has expired")).toBeVisible();
  await expect(error.getByRole('link', { name: 'Back home' })).toHaveAttribute('href', '/');
});

test('a third guest sees the full-room error (flow 4)', async ({ playerA, playerB, newPlayer }) => {
  await createRoom(playerA);
  const invite = playerA.url();
  await joinRoom(playerB, invite, GUEST);
  await expect(playerA.getByRole('button', { name: 'Ready', exact: true })).toBeEnabled();

  const playerC = await newPlayer();
  await joinRoom(playerC, invite, 'RacerC');
  const error = playerC.getByRole('alert').filter({ hasText: "Can't join this race" });
  await expect(error.getByText('This race already has two players')).toBeVisible();
  await expect(error.getByRole('link', { name: 'Back home' })).toHaveAttribute('href', '/');
});

test('closing a page mid-race shows a disconnect banner and a forfeit (flow 5)', async ({
  playerA,
  playerB,
}) => {
  await createRoom(playerA);
  await joinRoom(playerB, playerA.url(), GUEST);
  await startRace(playerA, playerB);
  const passage = await readPassage(playerA);

  await playerB.keyboard.type(passage.slice(0, 10));
  const opponentProgress = playerA.getByRole('progressbar', { name: GUEST });
  await expect(opponentProgress).toHaveAttribute('aria-valuenow', /^[1-9]\d*$/);

  await playerB.close();
  const banner = playerA.getByText(/^RacerB disconnected — waiting \d+s$/);
  await expect(banner).toBeVisible();
  await Promise.all([typeAtPace(playerA, passage, HOST_PACE_MS), expect(banner).toBeHidden()]);

  const results = playerA.getByRole('table', { name: 'Race results' });
  const winner = results.getByRole('row', { name: /RacerA/ });
  const forfeited = results.getByRole('row', { name: /RacerB/ });
  await expect(winner.getByRole('cell', { name: 'Win', exact: true })).toBeVisible();
  await expect(winner.getByRole('cell', { name: 'Finished', exact: true })).toBeVisible();
  await expect(forfeited.getByRole('cell', { name: 'Loss', exact: true })).toBeVisible();
  await expect(forfeited.getByRole('cell', { name: 'Forfeit', exact: true })).toBeVisible();
});
