import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { otc48State } from './02_SALES_ORDER_ENTRY.step';
import { FreightReportInputsPage } from '../pages/OTC/48/11_ALLOCATE_FREIGHT_TO_REVENUE_BUSINESS_UNIT';
import { AllocateFreightToRevenueBusinessUnitPage } from '../pages/OTC/48/11_ALLOCATE_FREIGHT_TO_REVENUE_BUSINESS_UNIT';

const { When, Then } = createBdd();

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
