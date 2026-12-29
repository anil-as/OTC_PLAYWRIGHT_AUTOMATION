// File role: Binds OTC48 BDD steps to workflow code in 15_sales_update.step.ts.

import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48_state, selected_report_cases } from './02_sales_order_entry.step';
import { SalesUpdatePage } from '../pages/otc/48/15_sales_update';

const { Given, When, Then } = createBdd();

Given('domestic printing is acknowledged for the current order', async ({ page }) => {
  const state = otc48_state(page);
  expect(state.result?.order_number).toBeTruthy();
  expect(state.print_invoice_domestic_result?.submission_acknowledged).toBe(true);
  expect(state.print_invoice_domestic_result?.order_number).toBe(state.result?.order_number);
});

When('I submit Sales Update for the selected order list after domestic printing acknowledgement', async ({ page }) => {
  const state = otc48_state(page);
  const orders = selected_report_cases(page).map(entry => {
    if (!entry.result) throw new Error('Every selected case requires its current order for Sales Update.');
    return entry.result.order_number;
  });
  if (!state.print_invoice_batch_result?.submission_acknowledged
    || JSON.stringify(state.print_invoice_batch_result.order_numbers) !== JSON.stringify(orders)) {
    throw new Error('Acknowledge domestic printing for the same complete order list before Sales Update.');
  }
  state.sales_update_batch_result = await new SalesUpdatePage(page).run_many(orders);
});

Then('Sales Update is acknowledged for the complete selected order list', async ({ page }) => {
  const result = otc48_state(page).sales_update_batch_result;
  expect(result?.submission_acknowledged).toBe(true);
  expect(result?.order_numbers).toEqual(selected_report_cases(page).map(entry => entry.result?.order_number));
});

When('I submit Sales Update for the current order in the main session', async ({ page }) => {
  const state = otc48_state(page);
  if (!state.result || !state.print_invoice_domestic_result?.submission_acknowledged
    || state.print_invoice_domestic_result.order_number !== state.result.order_number) {
    throw new Error('Acknowledge domestic invoice printing for the current order before Sales Update.');
  }
  state.sales_update_result = await new SalesUpdatePage(page).run(state.result.order_number);
});

Then('the Sales Update submission is acknowledged', async ({ page }) => {
  expect(otc48_state(page).sales_update_result?.submission_acknowledged).toBe(true);
});
