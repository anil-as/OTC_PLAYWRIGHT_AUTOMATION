import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48State } from './02_SALES_ORDER_ENTRY.step';
import { UpdatePreferenceOnBillableFreightPage } from '../pages/OTC/48/12_UPDATE_PREFERENCE_ON_BILLABLE_FREIGHT';

const { When, Then } = createBdd();

When('I update preference on billable freight in the secondary session', async ({ page }) => {
  const state = otc48State(page);
  if (!state.holds || !state.result) throw new Error('Prepare the secondary session and current order first.');
  state.billableFreightPreferenceResult = await new UpdatePreferenceOnBillableFreightPage(
    await state.holds.secondaryPageForReports()).run(state.result.orderNumber, false);
});

Then('the billable freight preference submission is acknowledged', async ({ page }) => {
  expect(otc48State(page).billableFreightPreferenceResult?.submissionAcknowledged).toBe(true);
});
