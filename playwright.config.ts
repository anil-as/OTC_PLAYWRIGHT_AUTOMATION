// File role: Configures the root Playwright runner for live OTC48 workflows.

import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

// Local credentials/test selection come from the ignored .env; CI can provide environment variables.
if (process.env.OTC48_DESKTOP_MODE !== '1' && existsSync('.env')) process.loadEnvFile('.env');

// A second runner must not clear trace files owned by a workflow still running.
// Workers inherit this identifier; simulated tests use a separate sibling folder.
const artifact_run_id = process.env.OTC48_ARTIFACT_RUN_ID ??= `${Date.now()}-${process.pid}`;
if (!/^[\w-]+$/.test(artifact_run_id)) throw new Error('OTC48_ARTIFACT_RUN_ID must contain only letters, numbers, underscores or hyphens.');

export default defineConfig({
  // All live workflow and standalone process commands select tagged TypeScript tests here.
  testDir: './tests',
  // Each workflow file contains the complete flow and its independent process tests.
  testMatch: '**/00_otc48_full_workflow.test.ts',
  outputDir: process.env.OTC48_DESKTOP_MODE === '1' ? `${process.env.OTC48_DESKTOP_OUTPUT}/${artifact_run_id}` : `test_results/live/${artifact_run_id}`,
  // Includes session logins, inventory preparation, order entry and load processing.
  // Individual UI actions and business-state checks retain their own bounded deadlines.
  timeout: 600_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright_report' }]],
  use: {
    // Keep the browser visible for npm test, login, sales and direct Playwright commands.
    headless: process.env.OTC48_DESKTOP_MODE === '1' && process.env.OTC48_BACKGROUND_LOGIN === '1',
    // Capture the initial failed run too; workflow retries can create duplicate orders.
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      // Use the installed full Chromium in headless mode too; the small installer does not ship a second headless-shell runtime.
      use: { ...devices['Desktop Chrome'], channel: 'chromium' },
    },
  ],
});
