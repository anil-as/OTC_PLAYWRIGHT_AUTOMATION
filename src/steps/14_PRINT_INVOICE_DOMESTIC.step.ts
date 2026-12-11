import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48State, selectedReportCases } from './02_SALES_ORDER_ENTRY.step';
import { PrintInvoiceDomesticPage } from '../pages/OTC/48/14_PRINT_INVOICE_DOMESTIC';
import { runInvoiceReports } from '../workflows/OTC/48/freightReports';

const { When, Then } = createBdd();

When('I print one domestic invoice order list after all selected Invoice Edit acknowledgements', async ({ page }) => {
  const orders = selectedReportCases(page).map(entry => {
    if (!entry.result || !entry.invoiceEditResult?.submissionAcknowledged
      || entry.invoiceEditResult.orderNumber !== entry.result.orderNumber) {
      throw new Error('Acknowledge and close Invoice Edit for every selected order before printing the list.');
    }
    return entry.result.orderNumber;
  });
  otc48State(page).printInvoiceBatchResult = await new PrintInvoiceDomesticPage(page).runMany(orders, undefined, false);
});

Then('domestic invoice printing is acknowledged for the complete selected order list', async ({ page }) => {
  const result = otc48State(page).printInvoiceBatchResult;
  expect(result?.submissionAcknowledged).toBe(true);
  expect(result?.orderNumbers).toEqual(selectedReportCases(page).map(entry => entry.result?.orderNumber));
});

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
