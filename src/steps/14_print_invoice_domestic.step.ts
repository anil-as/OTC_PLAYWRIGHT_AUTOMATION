// File role: Binds OTC48 BDD steps to workflow code in 14_print_invoice_domestic.step.ts.

import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48_state, selected_report_cases } from './02_sales_order_entry.step';
import { PrintInvoiceDomesticPage } from '../pages/otc/48/14_print_invoice_domestic';
import { run_invoice_reports } from '../workflows/otc/48/freight_reports';

const { When, Then } = createBdd();

When('I print one domestic invoice order list after all selected Invoice Edit acknowledgements', async ({ page }) => {
  const orders = selected_report_cases(page).map(entry => {
    if (!entry.result || !entry.invoice_edit_result?.submission_acknowledged
      || entry.invoice_edit_result.order_number !== entry.result.order_number) {
      throw new Error('Acknowledge and close Invoice Edit for every selected order before printing the list.');
    }
    return entry.result.order_number;
  });
  otc48_state(page).print_invoice_batch_result = await new PrintInvoiceDomesticPage(page).run_many(orders, undefined, false);
});

Then('domestic invoice printing is acknowledged for the complete selected order list', async ({ page }) => {
  const result = otc48_state(page).print_invoice_batch_result;
  expect(result?.submission_acknowledged).toBe(true);
  expect(result?.order_numbers).toEqual(selected_report_cases(page).map(entry => entry.result?.order_number));
});

When('I print the domestic invoice after Invoice Edit acknowledgement in the main session', async ({ page }) => {
  const state = otc48_state(page);
  if (!state.result || !state.invoice_edit_result?.submission_acknowledged
    || state.invoice_edit_result.order_number !== state.result.order_number) {
    throw new Error('Acknowledge Invoice Edit for the current order before printing.');
  }
  state.print_invoice_domestic_result = await new PrintInvoiceDomesticPage(page).run(state.result.order_number, undefined, false);
});

When('I prepare domestic printing alongside Invoice Edit and submit it after acknowledgement', async ({ page }) => {
  const state = otc48_state(page);
  if (!state.holds || !state.result) throw new Error('Prepare the current order and secondary session before invoice reports.');
  const results = await run_invoice_reports(page, await state.holds.secondary_page_for_reports(), state.result.order_number, undefined, { keep_batch_versions_open: true });
  state.invoice_edit_result = results.invoice_edit;
  state.print_invoice_domestic_result = results.print_invoice_domestic;
});

Then('the Print Invoice Domestic submission is acknowledged', async ({ page }) => {
  expect(otc48_state(page).print_invoice_domestic_result?.submission_acknowledged).toBe(true);
});
