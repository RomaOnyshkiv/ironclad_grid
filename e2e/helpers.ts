import { expect, type APIRequestContext, type Page } from '@playwright/test';

/** The server hosts one session; wait until earlier tests' players are gone. */
export async function waitForEmptySession(request: APIRequestContext): Promise<void> {
  await expect
    .poll(async () => ((await (await request.get('/health')).json()) as { phase: string }).phase, {
      timeout: 15_000,
    })
    .toBe('EMPTY');
}

export async function openGame(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('form', { name: 'Join game' })).toBeVisible();
}

export async function join(page: Page, name: string, secret = 'secret-123'): Promise<void> {
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Secret').fill(secret);
  await page.getByRole('button', { name: 'Join' }).click();
}

export async function hostGame(page: Page, players: '1 player' | '2 players', lives: string) {
  await expect(page.getByRole('form', { name: 'Game setup' })).toBeVisible();
  await page.getByText(players, { exact: true }).click();
  await page.getByText(lives, { exact: true }).click();
  await page.getByRole('button', { name: 'Start' }).click();
}

export function screen(page: Page): Promise<string | undefined> {
  return page.evaluate(() => window.__ironclad?.screen);
}
