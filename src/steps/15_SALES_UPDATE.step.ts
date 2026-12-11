import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48State, selectedReportCases } from './02_SALES_ORDER_ENTRY.step';
import { SalesUpdatePage } from '../pages/OTC/48/15_SALES_UPDATE';

const { When, Then } = createBdd();

When('I submit Sales Update for the selected order list after domestic printing acknowledgement', async ({ page }) => {
  const state = otc48State(page);
  const orders = selectedReportCases(page).map(entry => {
    if (!entry.result) throw new Error('Every selected case requires its current order for Sales Update.');
    return entry.result.orderNumber;
  });
  if (!state.printInvoiceBatchResult?.submissionAcknowledged
    || JSON.stringify(state.printInvoiceBatchResult.orderNumbers) !== JSON.stringify(orders)) {
    throw new Error('Acknowledge domestic printing for the same complete order list before Sales Update.');
  }
  state.salesUpdateBatchResult = await new SalesUpdatePage(page).runMany(orders);
});

Then('Sales Update is acknowledged for the complete selected order list', async ({ page }) => {
  const result = otc48State(page).salesUpdateBatchResult;
  expect(result?.submissionAcknowledged).toBe(true);
  expect(result?.orderNumbers).toEqual(selectedReportCases(page).map(entry => entry.result?.orderNumber));
});

When('I submit Sales Update for the current order in the main session', async ({ page }) => {
  const state = otc48State(page);
  if (!state.result || !state.printInvoiceDomesticResult?.submissionAcknowledged
    || state.printInvoiceDomesticResult.orderNumber !== state.result.orderNumber) {
    throw new Error('Acknowledge domestic invoice printing for the current order before Sales Update.');
  }
  state.salesUpdateResult = await new SalesUpdatePage(page).run(state.result.orderNumber);
});

Then('the Sales Update submission is acknowledged', async ({ page }) => {
  expect(otc48State(page).salesUpdateResult?.submissionAcknowledged).toBe(true);
});
