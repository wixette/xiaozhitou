import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const hasSystemChrome =
  !process.env.CI && existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    headless: true,
    ...(hasSystemChrome ? { channel: 'chrome' } : {}),
  },
  webServer: {
    command: 'pnpm --filter @xiaozhitou/web preview --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 20_000,
  },
});
