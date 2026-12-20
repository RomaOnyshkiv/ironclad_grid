import { expect, test } from '@playwright/test';
import { PHOTO_PLAYER } from './global-setup.ts';
import { hostGame, openGame, screen, waitForEmptySession } from './helpers.ts';

test.beforeEach(async ({ request }) => {
  await waitForEmptySession(request);
});

test('a player with a photo can pick the Photo skin and is drawn with it', async ({ page }) => {
  await openGame(page);
  const photo = page.getByRole('radio', { name: 'Photo' });
  await page.getByLabel('Name').fill(PHOTO_PLAYER);
  await expect(photo).toBeEnabled();
  await expect(page.locator('#photo-hint')).toHaveText(/photo was found/i);

  await page.getByText('Photo', { exact: true }).click();
  await page.getByLabel('Secret').fill('secret-123');
  await page.getByRole('button', { name: 'Join' }).click();
  await hostGame(page, '1 player', '3');
  await expect.poll(() => screen(page)).toBe('playing');
  await expect.poll(() => page.evaluate(() => window.__ironclad?.photoTanks)).toEqual(['P1']);
});

test('a name without a photo only gets the classic tank', async ({ page }) => {
  await openGame(page);
  await page.getByLabel('Name').fill('NoPhotoHere');
  await expect(page.locator('#photo-hint')).toHaveText(/no photo/i);
  await expect(page.getByRole('radio', { name: 'Photo' })).toBeDisabled();
});
