/**
 * Playwright configuration. Starts the E2E API (fake GitHub, canned Gemini) and the web app, then runs
 * the critical user journeys in a real browser. Locally it uses the installed Chrome (PW_CHROME_PATH);
 * in CI it uses the Chromium that `playwright install` provides.
 */
import { defineConfig } from '@playwright/test';

const API_PORT = 4100;
const WEB_PORT = 5174;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: 'retain-on-failure',
    launchOptions: process.env.PW_CHROME_PATH
      ? { executablePath: process.env.PW_CHROME_PATH, args: ['--no-sandbox'] }
      : {},
  },
  webServer: [
    {
      command: 'npx tsx e2e/testServer.ts',
      url: `http://127.0.0.1:${API_PORT}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        PORT: String(API_PORT),
        MONGODB_URI: `${process.env.MONGODB_TEST_HOST ?? 'mongodb://127.0.0.1:27017'}/keyrelay_e2e`,
        WEB_ORIGIN: `http://127.0.0.1:${WEB_PORT}`,
        PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}`,
        ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
      },
    },
    {
      // --bypass-lock: a separate instance on its own port, so it can run beside your own dev:web.
      command: `npm run dev -w web -- --host 127.0.0.1 --port ${WEB_PORT} --bypass-lock`,
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { VITE_API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});
