// File role: Binds OTC48 BDD steps to workflow code in 06_approve_load.step.ts.

import { expect, type Page } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { ApproveLoadPage } from '../pages/otc/48/06_approve_load';
import { otc48_state } from './02_sales_order_entry.step';

const { Given, When, Then } = createBdd();

function current_load(page: Page) {
  const state = otc48_state(page);
  const load_number = state.load_build_result?.load_number || state.approval_load_number;
  if (!load_number) throw new Error('Build a load or configure an existing load before approval.');
  return load_number;
}

function approval(page: Page) {
  const process = otc48_state(page).approval_page;
  if (!process) throw new Error('Open the current load for approval first.');
  return process;
}

Given('I have a configured existing load for approval', async ({ page }) => {
  const load_number = (process.env.OTC48_APPROVE_LOAD_NUMBER || '').trim();
  if (!/^\d+$/.test(load_number)) throw new Error('Set OTC48_APPROVE_LOAD_NUMBER to an existing load for independent approval.');
  otc48_state(page).approval_load_number = load_number;
});

When('I open the current load for approval in the main session', async ({ page }) => {
  const process = new ApproveLoadPage(page);
  otc48_state(page).approval_page = process;
  await process.open(current_load(page));
});

When('I tender the current load', async ({ page }) => {
  await approval(page).tender();
});

When('I accept the current load tender using the configured acceptance date', async ({ page }) => {
  await approval(page).accept_tender();
});

When('I submit approval for the current load', async ({ page }) => {
  otc48_state(page).approval_result = await approval(page).submit_approval();
});

Then('the approval action is submitted for the current load', async ({ page }) => {
  const result = otc48_state(page).approval_result;
  expect(result?.load_number).toBe(current_load(page));
  expect(result?.approval_submitted).toBe(true);
});

Then('I close the load approval application', async ({ page }) => {
  await approval(page).close();
});
