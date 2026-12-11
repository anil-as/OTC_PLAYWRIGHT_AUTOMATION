import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48State, selectedReportCases } from './02_SALES_ORDER_ENTRY.step';
import { InvoiceEditPage } from '../pages/OTC/48/13_INVOICE_EDIT';

const { When, Then } = createBdd();

When('I submit one Invoice Edit order list in the secondary session and close after acknowledgement', async ({ page }) => {
  const state = otc48State(page);
  if (!state.holds) throw new Error('Prepare the isolated secondary session before Invoice Edit.');
  const cases = selectedReportCases(page);
  const orders = cases.map(entry => {
    if (!entry.result) throw new Error('Every selected case requires its acknowledged sales order before Invoice Edit.');
    return entry.result.orderNumber;
  });
  const result = await new InvoiceEditPage(await state.holds.secondaryPageForReports()).runMany(orders);
  state.invoiceEditBatchResult = result;
  // runMany returns only after acknowledgement and application closure, releasing every matching order.
  for (const entry of cases) entry.invoiceEditResult = {
    orderNumber: entry.result!.orderNumber, program: result.program, version: result.version,
    submissionAcknowledged: result.submissionAcknowledged,
  };
});

Then('Invoice Edit is acknowledged for the complete selected order list and its application is closed', async ({ page }) => {
  const result = otc48State(page).invoiceEditBatchResult;
  expect(result?.submissionAcknowledged).toBe(true);
  expect(result?.orderNumbers).toEqual(selectedReportCases(page).map(entry => entry.result?.orderNumber));
});

When('I submit Invoice Edit for the current order in the secondary session', async ({ page }) => {
  const state = otc48State(page);
  if (!state.holds || !state.result) throw new Error('Prepare the current order and secondary session before Invoice Edit.');
  state.invoiceEditResult = await new InvoiceEditPage(await state.holds.secondaryPageForReports()).run(state.result.orderNumber);
});

Then('the Invoice Edit submission is acknowledged', async ({ page }) => {
  expect(otc48State(page).invoiceEditResult?.submissionAcknowledged).toBe(true);
});
