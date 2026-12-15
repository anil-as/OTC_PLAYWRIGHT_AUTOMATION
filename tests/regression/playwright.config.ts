import { defineConfig } from '@playwright/test';

// Local DOM regressions run without JDE credentials or business transactions.
// Run with npm run test_regression; the root config remains exclusive to live tests.
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  outputDir: '../../test_results/regression',
  use: { headless: true },
  reporter: 'list',
});
