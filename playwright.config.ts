import { defineConfig, devices } from '@playwright/test';

// E2E uses its own port so it never clashes with a live game on 8000 (e.g. on the Pi).
const PORT = Number(process.env.E2E_PORT ?? 8099);
const executablePath = process.env.CHROMIUM_PATH;

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['junit', { outputFile: 'test-results/e2e-junit.xml' }],
  ],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(executablePath ? { launchOptions: { executablePath } } : {}),
      },
    },
  ],
  webServer: {
    command: 'node packages/server/dist/main.js',
    url: `http://localhost:${PORT}/health`,
    // Short rejoin timeout so the single shared session resets quickly between tests.
    env: {
      PORT: String(PORT),
      REJOIN_TIMEOUT: '3',
      LOG_LEVEL: 'warn',
      USER_PHOTO_DIR: 'e2e/fixtures/user_photo',
    },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
