import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48State } from './02_SALES_ORDER_ENTRY.step';
import { FreightUpdatePage } from '../pages/OTC/48/10_FREIGHT_UPDATE';

const { When, Then } = createBdd();

When('I submit Freight Update for the current load and Excel Ship To', async ({ page }) => {
  const state = otc48State(page);
  if (!state.loadBuildResult || !state.data) throw new Error('Create the order and load before Freight Update.');
  state.freightUpdateResult = await new FreightUpdatePage(page).run({
    shipTo: state.data.header.shipTo, loadNumber: state.loadBuildResult.loadNumber,
  }, false);
});

Then('the Freight Update submission is acknowledged', async ({ page }) => {
  expect(otc48State(page).freightUpdateResult?.submissionAcknowledged).toBe(true);
});
