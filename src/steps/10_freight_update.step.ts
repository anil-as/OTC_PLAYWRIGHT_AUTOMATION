// File role: Binds OTC48 BDD steps to workflow code in 10_freight_update.step.ts.

import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48_state, selected_report_cases } from './02_sales_order_entry.step';
import { FreightUpdatePage } from '../pages/otc/48/10_freight_update';

const { Given, When, Then } = createBdd();

Given('the current case has its Excel Ship To and acknowledged load', async ({ page }) => {
  const state = otc48_state(page);
  expect(state.data?.header.ship_to).toBeTruthy();
  expect(state.load_build_result?.load_number).toBeTruthy();
});

When('I submit Freight Update for selected load lists grouped by Excel Ship To', async ({ page }) => {
  const inputs = selected_report_cases(page).map(entry => {
    if (!entry.data || !entry.load_build_result) throw new Error('Every selected case requires its Excel Ship To and current load.');
    return { ship_to: entry.data.header.ship_to, load_number: entry.load_build_result.load_number };
  });
  otc48_state(page).freight_update_batch_results = await new FreightUpdatePage(page).run_many(inputs, false);
});

Then('all grouped Freight Update submissions are acknowledged', async ({ page }) => {
  const results = otc48_state(page).freight_update_batch_results;
  expect(results?.length).toBeGreaterThan(0);
  expect(results?.every(result => result.submission_acknowledged)).toBe(true);
});

When('I submit Freight Update for the current load and Excel Ship To', async ({ page }) => {
  const state = otc48_state(page);
  if (!state.load_build_result || !state.data) throw new Error('Create the order and load before Freight Update.');
  state.freight_update_result = await new FreightUpdatePage(page).run({
    ship_to: state.data.header.ship_to, load_number: state.load_build_result.load_number,
  }, false);
});

Then('the Freight Update submission is acknowledged', async ({ page }) => {
  expect(otc48_state(page).freight_update_result?.submission_acknowledged).toBe(true);
});
