// File role: Binds OTC48 BDD steps to workflow code in 12_update_preference_on_billable_freight.step.ts.

import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48_state } from './02_sales_order_entry.step';
import { UpdatePreferenceOnBillableFreightPage } from '../pages/otc/48/12_update_preference_on_billable_freight';

const { Given, When, Then } = createBdd();

Given('freight allocation is acknowledged for the current order', async ({ page }) => {
  const state = otc48_state(page);
  expect(state.result?.order_number).toBeTruthy();
  expect(state.allocation_result?.submission_acknowledged).toBe(true);
  expect(state.allocation_result?.input.order_number).toBe(state.result?.order_number);
});

When('I update preference on billable freight in the secondary session', async ({ page }) => {
  const state = otc48_state(page);
  if (!state.holds || !state.result) throw new Error('Prepare the secondary session and current order first.');
  state.billable_freight_preference_result = await new UpdatePreferenceOnBillableFreightPage(
    await state.holds.secondary_page_for_reports()).run(state.result.order_number, false);
});

Then('the billable freight preference submission is acknowledged', async ({ page }) => {
  expect(otc48_state(page).billable_freight_preference_result?.submission_acknowledged).toBe(true);
});
