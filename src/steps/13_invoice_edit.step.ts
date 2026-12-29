// File role: Binds OTC48 BDD steps to workflow code in 13_invoice_edit.step.ts.

import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48_state, selected_report_cases } from './02_sales_order_entry.step';
import { InvoiceEditPage } from '../pages/otc/48/13_invoice_edit';

const { When, Then } = createBdd();

When('I submit one Invoice Edit order list in the secondary session and close after acknowledgement', async ({ page }) => {
  const state = otc48_state(page);
  if (!state.holds) throw new Error('Prepare the isolated secondary session before Invoice Edit.');
  const cases = selected_report_cases(page);
  const orders = cases.map(entry => {
    if (!entry.result) throw new Error('Every selected case requires its acknowledged sales order before Invoice Edit.');
    return entry.result.order_number;
  });
  const result = await new InvoiceEditPage(await state.holds.secondary_page_for_reports()).run_many(orders);
  state.invoice_edit_batch_result = result;
  // runMany returns only after acknowledgement and application closure, releasing every matching order.
  for (const entry of cases) entry.invoice_edit_result = {
    order_number: entry.result!.order_number, program: result.program, version: result.version,
    submission_acknowledged: result.submission_acknowledged,
  };
});

Then('Invoice Edit is acknowledged for the complete selected order list and its application is closed', async ({ page }) => {
  const result = otc48_state(page).invoice_edit_batch_result;
  expect(result?.submission_acknowledged).toBe(true);
  expect(result?.order_numbers).toEqual(selected_report_cases(page).map(entry => entry.result?.order_number));
});

When('I submit Invoice Edit for the current order in the secondary session', async ({ page }) => {
  const state = otc48_state(page);
  if (!state.holds || !state.result) throw new Error('Prepare the current order and secondary session before Invoice Edit.');
  state.invoice_edit_result = await new InvoiceEditPage(await state.holds.secondary_page_for_reports()).run(state.result.order_number);
});

Then('the Invoice Edit submission is acknowledged', async ({ page }) => {
  expect(otc48_state(page).invoice_edit_result?.submission_acknowledged).toBe(true);
});
