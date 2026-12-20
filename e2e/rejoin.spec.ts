import { expect, test, type Page } from '@playwright/test';
import { hostGame, join, openGame, screen, waitForEmptySession } from './helpers.ts';

test.beforeEach(async ({ request }) => {
  await waitForEmptySession(request);
});

const presence = (page: Page, slot: string) =>
  page.evaluate((s) => window.__ironclad?.hud?.players.find((p) => p.slot === s)?.present, slot);

test('P2 drops mid-game, P1 keeps playing, and P2 rejoins with the same name and secret', async ({
  browser,
}) => {
  const host = await (await browser.newContext()).newPage();
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();

  await openGame(host);
  await join(host, 'Roma', 'host-secret');
  await hostGame(host, '2 players', '3');
  await openGame(guest);
  await join(guest, 'Ann', 'guest-secret');
  await expect.poll(() => screen(guest)).toBe('playing');
  await expect.poll(() => presence(host, 'P2')).toBe(true);

  // P2's browser goes away.
  await guestContext.close();
  await expect.poll(() => presence(host, 'P2')).toBe(false);

  // P1 keeps playing meanwhile.
  const tickBefore = await host.evaluate(() => window.__ironclad?.tick ?? 0);
  await expect
    .poll(() => host.evaluate(() => window.__ironclad?.tick ?? 0))
    .toBeGreaterThan(tickBefore);

  // A wrong secret is refused…
  const impostor = await (await browser.newContext()).newPage();
  await openGame(impostor);
  await join(impostor, 'Ann', 'not-the-secret');
  await expect(impostor.getByRole('alert')).toHaveText(/secret doesn't match/i);
  await impostor.context().close();

  // …the right one gets P2 back into the running game.
  const back = await (await browser.newContext()).newPage();
  await openGame(back);
  await join(back, 'Ann', 'guest-secret');
  await expect.poll(() => screen(back)).toBe('playing');
  expect(await back.evaluate(() => window.__ironclad?.you)).toBe('P2');
  await expect.poll(() => presence(host, 'P2')).toBe(true);

  await host.context().close();
  await back.context().close();
});
