// File role: Verifies simulated OTC workflow behavior in playwright.config.ts.

import { defineConfig } from '@playwright/test';
import { readdirSync } from 'node:fs';

// Keep CI groups explicit so a new regression cannot silently miss CI coverage.
const regression_groups = {
  shared_jde_helpers: ['data_browser', 'fastpath', 'healer_demo', 'jde_messages', 'jde_navigation', 'loading', 'session_preparation', 'submission_response'],
  sales_and_inventory: ['hold_release_reuse', 'lot_availability', 'lot_inventory_actions', 'lot_preparation', 'sales_order_details', 'sales_order_header', 'sales_order_reuse', 'sales_order_submit'],
  load_processing: ['approve_load', 'load_build_excel', 'load_build_selection', 'pick_confirm', 'trailer_seal'],
  load_confirmation: ['confirm_load'],
  freight_reports: ['freight', 'report_lists'],
  invoice_and_sales_reports: ['invoice_reports', 'sales_update'],
  workflow_selection: ['workflow_batch', 'workflow_summary'],
  desktop_ui: ['local_desktop', 'workbook_screen'],
};
const grouped_files = Object.values(regression_groups).flat().map(stem => `${stem}.spec.ts`);
const discovered_files = readdirSync(__dirname).filter(name => name.endsWith('.spec.ts'));
const invalid_files = [...new Set([...grouped_files, ...discovered_files])].filter(name =>
  !discovered_files.includes(name) || grouped_files.filter(file => file === name).length !== 1);
if (invalid_files.length) throw new Error(`Every regression file must belong to exactly one CI group: ${invalid_files.join(', ')}`);

// Local DOM regressions run without JDE credentials or business transactions.
// Run with npm run test_regression; the root config remains exclusive to live tests.
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  outputDir: '../../test_results/regression',
  use: { headless: true },
  reporter: 'list',
  projects: Object.entries(regression_groups).map(([name, stems]) => ({
    name,
    // Confirm Load cases own their pages and fixtures. Parallelize independent
    // scenarios so bounded no-acknowledgement tests do not serialize the file.
    fullyParallel: name === 'load_confirmation',
    testMatch: stems.map(stem => `**/${stem}.spec.ts`),
  })),
});
