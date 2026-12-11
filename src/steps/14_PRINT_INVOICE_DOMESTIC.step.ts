import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48State } from './02_SALES_ORDER_ENTRY.step';
import { PrintInvoiceDomesticPage } from '../pages/OTC/48/14_PRINT_INVOICE_DOMESTIC';
import { runInvoiceReports } from '../workflows/OTC/48/freightReports';

const { When, Then } = createBdd();

When('I print the domestic invoice after Invoice Edit acknowledgement in the main session', async ({ page }) => {
  const state = otc48State(page);
  if (!state.result || !state.invoiceEditResult?.submissionAcknowledged
    || state.invoiceEditResult.orderNumber !== state.result.orderNumber) {
    throw new Error('Acknowledge Invoice Edit for the current order before printing.');
  }
  state.printInvoiceDomesticResult = await new PrintInvoiceDomesticPage(page).run(state.result.orderNumber, undefined, false);
});

When('I prepare domestic printing alongside Invoice Edit and submit it after acknowledgement', async ({ page }) => {
  const state = otc48State(page);
  if (!state.holds || !state.result) throw new Error('Prepare the current order and secondary session before invoice reports.');
  const results = await runInvoiceReports(page, await state.holds.secondaryPageForReports(), state.result.orderNumber, undefined, { keepBatchVersionsOpen: true });
  state.invoiceEditResult = results.invoiceEdit;
  state.printInvoiceDomesticResult = results.printInvoiceDomestic;
});

Then('the Print Invoice Domestic submission is acknowledged', async ({ page }) => {
  expect(otc48State(page).printInvoiceDomesticResult?.submissionAcknowledged).toBe(true);
});
