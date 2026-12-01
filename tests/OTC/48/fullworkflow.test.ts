// Workflow entry point: add reusable actions here in execution order.
// Playwright discovers this file only; login.test.ts and salesorder.test.ts export
// actions rather than registering tests. Each test receives a fresh page/session.
import { test } from '@playwright/test';
import { login } from './login.test';
import { salesOrderEntry } from './salesorder.test';

// npm test selects @workflow. Reuse the same page so login remains active for every action.
test('Execute the OTC 48 workflow', { tag: '@workflow' }, async ({ page }) => {
  await login(page);
  await salesOrderEntry(page);
});

// npm run login selects only this authentication check.
test('Log into JD Edwards', { tag: '@login' }, async ({ page }) => {
  await login(page);
});

// npm run sales supplies its own login; it never depends on another test having run first.
test('Sales Order Entry', { tag: '@sales' }, async ({ page }) => {
  await login(page);
  await salesOrderEntry(page);
});
