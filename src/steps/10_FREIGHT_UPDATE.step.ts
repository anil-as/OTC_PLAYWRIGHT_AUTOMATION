import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48State, selectedReportCases } from './02_SALES_ORDER_ENTRY.step';
import { FreightUpdatePage } from '../pages/OTC/48/10_FREIGHT_UPDATE';

const { When, Then } = createBdd();

When('I submit Freight Update for selected load lists grouped by Excel Ship To', async ({ page }) => {
  const inputs = selectedReportCases(page).map(entry => {
    if (!entry.data || !entry.loadBuildResult) throw new Error('Every selected case requires its Excel Ship To and current load.');
    return { shipTo: entry.data.header.shipTo, loadNumber: entry.loadBuildResult.loadNumber };
  });
  otc48State(page).freightUpdateBatchResults = await new FreightUpdatePage(page).runMany(inputs, false);
});

Then('all grouped Freight Update submissions are acknowledged', async ({ page }) => {
  const results = otc48State(page).freightUpdateBatchResults;
  expect(results?.length).toBeGreaterThan(0);
  expect(results?.every(result => result.submissionAcknowledged)).toBe(true);
});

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
