// File role: Binds OTC48 BDD steps to workflow code in 11_allocate_freight_to_revenue_business_unit.step.ts.

import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48_state, selected_report_cases } from './02_sales_order_entry.step';
import { FreightReportInputsPage } from '../pages/otc/48/11_allocate_freight_to_revenue_business_unit';
import { AllocateFreightToRevenueBusinessUnitPage } from '../pages/otc/48/11_allocate_freight_to_revenue_business_unit';

const { Given, When, Then } = createBdd();

Given('the current order and isolated report sessions are ready', async ({ page }) => {
  const state = otc48_state(page);
  expect(state.result?.order_number).toBeTruthy();
  if (!state.holds) throw new Error('Prepare the workflow-owned isolated report sessions first.');
});

When('I read F4981 for all selected orders in one secondary inquiry', async ({ page }) => {
  const state = otc48_state(page);
  if (!state.holds) throw new Error('Prepare the isolated secondary session before the F4981 batch lookup.');
  const lookup = new FreightReportInputsPage(await state.holds.secondary_page_for_reports());
  try {
    for (const entry of selected_report_cases(page)) {
      if (!entry.result) throw new Error('Each selected case requires its acknowledged order number.');
      entry.freight_report_inputs = await lookup.read(entry.result.order_number, false);
    }
  } finally { await lookup.close(); }
});

When('I allocate freight using order lists grouped by BP OF and Original Order Type', async ({ page }) => {
  const inputs = selected_report_cases(page).map(entry => {
    if (!entry.freight_report_inputs) throw new Error('Read real F4981 inputs for every selected order before allocation.');
    return entry.freight_report_inputs;
  });
  otc48_state(page).allocation_batch_results = await new AllocateFreightToRevenueBusinessUnitPage(page).run_many(inputs, false);
});

Then('all grouped freight allocation submissions are acknowledged', async ({ page }) => {
  const results = otc48_state(page).allocation_batch_results;
  expect(results?.length).toBeGreaterThan(0);
  expect(results?.every(result => result.submission_acknowledged)).toBe(true);
});

When('I read the first F4981 row for the current order in the secondary session', async ({ page }) => {
  const state = otc48_state(page);
  if (!state.holds || !state.result) throw new Error('The current order and secondary session are required for F4981.');
  state.freight_report_inputs = await new FreightReportInputsPage(await state.holds.secondary_page_for_reports()).read(state.result.order_number);
});

When('I allocate freight to the revenue business unit in the main session', async ({ page }) => {
  const state = otc48_state(page);
  if (!state.freight_report_inputs) throw new Error('Read F4981 inputs before allocating freight.');
  state.allocation_result = await new AllocateFreightToRevenueBusinessUnitPage(page).run(state.freight_report_inputs, false);
});

Then('the freight allocation submission is acknowledged', async ({ page }) => {
  expect(otc48_state(page).allocation_result?.submission_acknowledged).toBe(true);
});
