import { createBdd } from 'playwright-bdd';
import { expect, type Page } from '@playwright/test';
import { HoldProcess } from '../pages/OTC/48/03_HOLD_PROCESS';
import { readHoldProcessTestData, readSalesOrderTestData } from '../utils/excelReader';
import { quantityShortfall } from '../utils/LotPreparation';
import { otc48State } from './02_SALES_ORDER_ENTRY.step';

const { Given, When, Then, After } = createBdd();

function holds(page: Page) {
  const process = otc48State(page).holds;
  if (!process) throw new Error('Start the main and secondary JDE sessions before the hold process.');
  return process;
}

function holdInput(page: Page) {
  const input = otc48State(page).holdInput;
  if (!input) throw new Error('Load the configured hold inputs first.');
  return input;
}

Given('the main and secondary sessions are ready with lot stock prepared and third-session hold removal available', async ({ page }) => {
  const process = new HoldProcess(page);
  otc48State(page).holds = process;
  const state = otc48State(page);
  const data = state.data || readSalesOrderTestData();
  await process.start(data);
  state.preparedLots = process.getLotPreparationResults();
  state.thirdSession = process.getThirdSession();
});

Given('the main session is logged in while the secondary prepares inventory and the third handles lot holds', async ({ page }) => {
  const state = otc48State(page);
  state.holds = new HoldProcess(page);
  await state.holds.start(state.data || readSalesOrderTestData(), true);
  state.thirdSession = state.holds.getThirdSession();
});

Then('the temporary third session is closed after lot preparation', async ({ page }) => {
  const process = holds(page);
  await process.waitForPreparation();
  process.getThirdSession().verifyClosed();
});

Then('all selected Excel lots have sufficient On Hand stock before sales entry', async ({ page }) => {
  const state = otc48State(page);
  await holds(page).waitForPreparation();
  state.preparedLots = holds(page).getLotPreparationResults();
  expect(state.preparedLots?.length).toBeGreaterThan(0);
  for (const lot of state.preparedLots || []) {
    expect(quantityShortfall(lot.quantityRequired, lot.onHandQuantity), `Sufficient stock for ${lot.itemNumber}, lot ${lot.lotNumber}`).toBe('0');
    expect(lot.lotStatusCode, `Lot ${lot.lotNumber} must be unheld before sales entry`).toBe('');
  }
});

Then('the workflow sessions are isolated and ready for their processes', async ({ page }) => {
  await holds(page).verifyReady();
});

Given('I have a configured hold code and branch plant for password lookup', async ({ page }) => {
  otc48State(page).holdInput = readHoldProcessTestData();
});

Given('I have a configured existing order, hold code and branch plant for hold release', async ({ page }) => {
  otc48State(page).holdInput = readHoldProcessTestData(true);
});

When('I look up the configured hold password in the secondary session', async ({ page }) => {
  const { holdCode, branchPlant } = holdInput(page);
  await holds(page).lookupPassword(holdCode, branchPlant);
});

Then('the retrieved hold password is available for release', async ({ page }) => {
  const { holdCode, branchPlant } = holdInput(page);
  holds(page).verifyPasswordAvailable(holdCode, branchPlant);
});

When('I release the captured order holds in the main session using the secondary session passwords', async ({ page }) => {
  const { result, data } = otc48State(page);
  if (!result || !data) throw new Error('Finish and record Sales Order Entry before releasing its holds.');
  await holds(page).release(result, data.header.branchPlant);
});

Then('all captured order holds are verified as released', async ({ page }) => {
  const { result } = otc48State(page);
  if (!result) throw new Error('No created order is available to verify.');
  holds(page).verifyReleased(result);
});

When('I release the configured order hold in the main session using the retrieved password', async ({ page }) => {
  const { orderNumber, holdCode, branchPlant } = holdInput(page);
  await holds(page).release({ orderNumber, holdCodes: [holdCode] }, branchPlant);
});

Then('the configured order hold is verified as released', async ({ page }) => {
  const { orderNumber, holdCode } = holdInput(page);
  holds(page).verifyReleased({ orderNumber, holdCodes: [holdCode] });
});

Then('I close the hold applications using their Close buttons', async ({ page }) => {
  // Main-session release closes its inquiry after verification; this joins the
  // secondary lookups and closes that inquiry before browser-session cleanup.
  await holds(page).waitForPasswords();
});

Then('I close the secondary and third JDE sessions', async ({ page }) => {
  await holds(page).waitForPasswords();
  await holds(page).close();
});

// Also runs when a scenario fails, so the secondary login cannot outlive its test.
After(async ({ page }) => {
  await otc48State(page).holds?.close();
});


