import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48State, selectedReportCases } from './02_SALES_ORDER_ENTRY.step';
import { FreightReportInputsPage } from '../pages/OTC/48/11_ALLOCATE_FREIGHT_TO_REVENUE_BUSINESS_UNIT';
import { AllocateFreightToRevenueBusinessUnitPage } from '../pages/OTC/48/11_ALLOCATE_FREIGHT_TO_REVENUE_BUSINESS_UNIT';

const { When, Then } = createBdd();

When('I read F4981 for all selected orders in one secondary inquiry', async ({ page }) => {
  const state = otc48State(page);
  if (!state.holds) throw new Error('Prepare the isolated secondary session before the F4981 batch lookup.');
  const lookup = new FreightReportInputsPage(await state.holds.secondaryPageForReports());
  try {
    for (const entry of selectedReportCases(page)) {
      if (!entry.result) throw new Error('Each selected case requires its acknowledged order number.');
      entry.freightReportInputs = await lookup.read(entry.result.orderNumber, false);
    }
  } finally { await lookup.close(); }
});

When('I allocate freight using order lists grouped by BP OF and Original Order Type', async ({ page }) => {
  const inputs = selectedReportCases(page).map(entry => {
    if (!entry.freightReportInputs) throw new Error('Read real F4981 inputs for every selected order before allocation.');
    return entry.freightReportInputs;
  });
  otc48State(page).allocationBatchResults = await new AllocateFreightToRevenueBusinessUnitPage(page).runMany(inputs, false);
});

Then('all grouped freight allocation submissions are acknowledged', async ({ page }) => {
  const results = otc48State(page).allocationBatchResults;
  expect(results?.length).toBeGreaterThan(0);
  expect(results?.every(result => result.submissionAcknowledged)).toBe(true);
});

When('I read the first F4981 row for the current order in the secondary session', async ({ page }) => {
  const state = otc48State(page);
  if (!state.holds || !state.result) throw new Error('The current order and secondary session are required for F4981.');
  state.freightReportInputs = await new FreightReportInputsPage(await state.holds.secondaryPageForReports()).read(state.result.orderNumber);
});

When('I allocate freight to the revenue business unit in the main session', async ({ page }) => {
  const state = otc48State(page);
  if (!state.freightReportInputs) throw new Error('Read F4981 inputs before allocating freight.');
  state.allocationResult = await new AllocateFreightToRevenueBusinessUnitPage(page).run(state.freightReportInputs, false);
});

Then('the freight allocation submission is acknowledged', async ({ page }) => {
  expect(otc48State(page).allocationResult?.submissionAcknowledged).toBe(true);
});
