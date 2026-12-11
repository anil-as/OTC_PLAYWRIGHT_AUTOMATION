import { defineConfig } from '@playwright/test';

// Local DOM regressions run without JDE credentials or business transactions.
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  outputDir: '../../test-results/regression',
  use: { headless: true },
  reporter: 'list',
});
