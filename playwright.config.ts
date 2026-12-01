import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

// Local credentials/test selection come from the ignored .env; CI can provide environment variables.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  testDir: './tests',
  // Exclude action modules from discovery so imports do not register duplicate tests.
  testMatch: '**/fullworkflow.test.ts',
  // Includes login, server-backed transitions, warning confirmations and all detail lines.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    // Keep the browser visible for npm test, login, sales and direct Playwright commands.
    headless: false,
    // Traces are captured only if a retry is configured and that first retry runs.
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
