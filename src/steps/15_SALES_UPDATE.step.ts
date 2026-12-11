import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48State } from './02_SALES_ORDER_ENTRY.step';
import { SalesUpdatePage } from '../pages/OTC/48/15_SALES_UPDATE';

const { When, Then } = createBdd();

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
