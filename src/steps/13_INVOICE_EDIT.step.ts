import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48State } from './02_SALES_ORDER_ENTRY.step';
import { InvoiceEditPage } from '../pages/OTC/48/13_INVOICE_EDIT';

const { When, Then } = createBdd();

When('I submit Invoice Edit for the current order in the secondary session', async ({ page }) => {
  const state = otc48State(page);
  if (!state.holds || !state.result) throw new Error('Prepare the current order and secondary session before Invoice Edit.');
  state.invoiceEditResult = await new InvoiceEditPage(await state.holds.secondaryPageForReports()).run(state.result.orderNumber);
});

Then('the Invoice Edit submission is acknowledged', async ({ page }) => {
  expect(otc48State(page).invoiceEditResult?.submissionAcknowledged).toBe(true);
});
