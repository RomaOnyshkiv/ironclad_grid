import { expect, test, type Page } from '@playwright/test';
import { hostGame, join, openGame, screen, waitForEmptySession } from './helpers.ts';

test.beforeEach(async ({ request }) => {
  await waitForEmptySession(request);
});

const GRID = 26;
/** Stage 1 has brick directly above P1's spawn (cells 8–9, rows 18–19). */
const BRICK_ABOVE_P1 = 19 * GRID + 8;
const BRICK = 1;
const EMPTY = 0;

const tileAt = (page: Page, index: number) =>
  page.evaluate((i) => window.__ironclad?.tiles?.[i] ?? null, index);

test('2 players see both tanks, and a brick shot by P1 disappears for P2 too', async ({
  browser,
}) => {
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();

  await openGame(host);
  await join(host, 'Roma');
  await hostGame(host, '2 players', '3');
  await openGame(guest);
  await join(guest, 'Ann');
  await expect.poll(() => screen(host)).toBe('playing');
  await expect.poll(() => screen(guest)).toBe('playing');

  for (const page of [host, guest]) {
    await expect
      .poll(() => page.evaluate(() => window.__ironclad?.playerTanks.map((t) => t.slot).sort()))
      .toEqual(['P1', 'P2']);
  }
  await expect(host.locator('canvas')).toBeVisible();
  expect(await tileAt(guest, BRICK_ABOVE_P1)).toBe(BRICK);

  // P1 faces up at spawn; holding Space fires straight into the brick above.
  await host.keyboard.down('Space');
  await expect.poll(() => tileAt(guest, BRICK_ABOVE_P1), { timeout: 5000 }).toBe(EMPTY);
  await host.keyboard.up('Space');
  expect(await tileAt(host, BRICK_ABOVE_P1)).toBe(EMPTY);

  await host.context().close();
  await guest.context().close();
});

test('the keyboard drives the tank', async ({ page }) => {
  await openGame(page);
  await join(page, 'Roma');
  await hostGame(page, '1 player', '3');
  await expect.poll(() => screen(page)).toBe('playing');
  const p1 = () => page.evaluate(() => window.__ironclad?.playerTanks.find((t) => t.slot === 'P1'));
  await expect.poll(p1).toBeDefined();
  const start = (await p1())!;

  await page.keyboard.down('ArrowUp');
  await expect.poll(async () => (await p1())?.y ?? start.y).toBeLessThan(start.y);
  await page.keyboard.up('ArrowUp');

  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await p1())?.dir).toBe('right');
  await page.keyboard.up('KeyD');
});
