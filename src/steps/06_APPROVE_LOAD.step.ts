import { expect, type Page } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { ApproveLoadPage } from '../pages/OTC/48/06_APPROVE_LOAD';
import { otc48State } from './02_SALES_ORDER_ENTRY.step';

const { Given, When, Then } = createBdd();

function currentLoad(page: Page) {
  const state = otc48State(page);
  const loadNumber = state.loadBuildResult?.loadNumber || state.approvalLoadNumber;
  if (!loadNumber) throw new Error('Build a load or configure an existing load before approval.');
  return loadNumber;
}

function approval(page: Page) {
  const process = otc48State(page).approvalPage;
  if (!process) throw new Error('Open the current load for approval first.');
  return process;
}

Given('I have a configured existing load for approval', async ({ page }) => {
  const loadNumber = (process.env.OTC48_APPROVE_LOAD_NUMBER || '').trim();
  if (!/^\d+$/.test(loadNumber)) throw new Error('Set OTC48_APPROVE_LOAD_NUMBER to an existing load for independent approval.');
  otc48State(page).approvalLoadNumber = loadNumber;
});

When('I open the current load for approval in the main session', async ({ page }) => {
  const process = new ApproveLoadPage(page);
  otc48State(page).approvalPage = process;
  await process.open(currentLoad(page));
});

When('I tender the current load', async ({ page }) => {
  await approval(page).tender();
});

When('I accept the current load tender using the configured acceptance date', async ({ page }) => {
  await approval(page).acceptTender();
});

When('I submit approval for the current load', async ({ page }) => {
  otc48State(page).approvalResult = await approval(page).submitApproval();
});

Then('the approval action is submitted for the current load', async ({ page }) => {
  const result = otc48State(page).approvalResult;
  expect(result?.loadNumber).toBe(currentLoad(page));
  expect(result?.approvalSubmitted).toBe(true);
});

Then('I close the load approval application', async ({ page }) => {
  await approval(page).close();
});
