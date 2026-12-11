import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { ConfirmLoadPage } from '../pages/OTC/48/09_CONFIRM_LOAD';
import { readConfirmLoadNumber } from '../utils/excelReader';
import { otc48State } from './02_SALES_ORDER_ENTRY.step';

const { Given, When, Then } = createBdd();

Given('I have a configured existing load for confirmation', async ({ page }) => {
  otc48State(page).confirmLoadNumber = readConfirmLoadNumber();
});

When('I confirm the current load in the main session', async ({ page }) => {
  const state = otc48State(page);
  const loadNumber = state.loadBuildResult?.loadNumber || state.confirmLoadNumber;
  if (!loadNumber) throw new Error('Provide a current load number before confirming the load.');
  state.confirmLoadResult = await new ConfirmLoadPage(page).confirm(loadNumber);
});

Then('the load confirmation is submitted and its application is closed', async ({ page }) => {
  const state = otc48State(page);
  expect(state.confirmLoadResult).toMatchObject({
    loadNumber: state.loadBuildResult?.loadNumber || state.confirmLoadNumber, confirmationSubmitted: true,
  });
});
