import { expect, test } from '@playwright/test';

test('page loads, connects over WebSocket and shows the release', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#release')).toContainText('Ironclad Grid ·');
  await expect.poll(() => page.evaluate(() => window.__ironclad?.connection)).toBe('connected');
  await expect(page.locator('canvas')).toBeVisible();
});

test('health endpoint reports ok', async ({ request }) => {
  const res = await request.get('/health');
  expect(res.ok()).toBe(true);
  expect(await res.json()).toMatchObject({ status: 'ok' });
});
