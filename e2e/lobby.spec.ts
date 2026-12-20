import { expect, test } from '@playwright/test';
import { hostGame, join, openGame, screen, waitForEmptySession } from './helpers.ts';

test.beforeEach(async ({ request }) => {
  await waitForEmptySession(request);
});

test('1 player: join, pick mode and lives, and the game starts', async ({ page }) => {
  await openGame(page);
  await join(page, 'Roma');
  await hostGame(page, '1 player', '3');
  await expect.poll(() => screen(page)).toBe('playing');
  await expect(page.locator('#overlay')).toBeHidden();
});

test('2 players: host waits, the second player joins, both start', async ({ browser }) => {
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();

  await openGame(host);
  await join(host, 'Roma');
  await hostGame(host, '2 players', '5');
  await expect(host.getByRole('heading', { name: 'Waiting for Player 2…' })).toBeVisible();
  await expect(host.getByText('2 players · 5 lives each')).toBeVisible();

  await openGame(guest);
  await join(guest, 'Ann');
  await expect.poll(() => screen(host)).toBe('playing');
  await expect.poll(() => screen(guest)).toBe('playing');
  expect(await guest.evaluate(() => window.__ironclad?.you)).toBe('P2');

  await host.context().close();
  await guest.context().close();
});

test('a third player is turned away with an explanation', async ({ browser }) => {
  const host = await (await browser.newContext()).newPage();
  const late = await (await browser.newContext()).newPage();

  await openGame(host);
  await join(host, 'Roma');
  await hostGame(host, '1 player', 'Unlimited');
  await expect.poll(() => screen(host)).toBe('playing');

  await openGame(late);
  await join(late, 'Late');
  await expect(late.getByRole('alert')).toHaveText(/game is in progress/i);

  await host.context().close();
  await late.context().close();
});

test('the join form validates input before sending', async ({ page }) => {
  await openGame(page);
  await join(page, ' bad name', 'x');
  await expect(page.getByRole('alert')).toHaveText(/Name:/);
  await page.getByLabel('Name').fill('Good');
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByRole('alert')).toHaveText(/Secret:/);
});
