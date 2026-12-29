// File role: Binds OTC48 BDD steps to workflow code in 03_hold_process.step.ts.

import { createBdd } from 'playwright-bdd';
import { expect, type Page } from '@playwright/test';
import { HoldProcess } from '../pages/otc/48/03_hold_process';
import { read_hold_process_test_data, read_sales_order_test_data } from '../utils/excel_reader';
import { quantity_shortfall } from '../utils/lot_preparation';
import { otc48_state } from './02_sales_order_entry.step';

const { Given, When, Then, After } = createBdd();

function holds(page: Page) {
  const process = otc48_state(page).holds;
  if (!process) throw new Error('Start the main and secondary JDE sessions before the hold process.');
  return process;
}

function hold_input(page: Page) {
  const input = otc48_state(page).hold_input;
  if (!input) throw new Error('Load the configured hold inputs first.');
  return input;
}

Given('inventory preparation and isolated sessions are ready', async ({ page }) => {
  const process = new HoldProcess(page);
  otc48_state(page).holds = process;
  const state = otc48_state(page);
  const data = state.data || read_sales_order_test_data();
  await process.start(data);
  state.prepared_lots = process.get_lot_preparation_results();
  state.third_session = process.get_third_session();
});

Given('the main session is ready while inventory preparation runs in isolated sessions', async ({ page }) => {
  const state = otc48_state(page);
  state.holds = new HoldProcess(page);
  await state.holds.start(state.data || read_sales_order_test_data(), true);
  state.third_session = state.holds.get_third_session();
});

Then('any temporary inventory session is closed after preparation', async ({ page }) => {
  const process = holds(page);
  await process.wait_for_preparation();
  process.get_third_session().verify_closed();
});

Then('prepared inventory covers the selected demand and required lot holds are cleared', async ({ page }) => {
  const state = otc48_state(page);
  await holds(page).wait_for_preparation();
  state.prepared_lots = holds(page).get_lot_preparation_results();
  expect(state.prepared_lots?.length).toBeGreaterThan(0);
  for (const lot of state.prepared_lots || []) {
    expect(quantity_shortfall(lot.quantity_required, lot.on_hand_quantity), `Sufficient stock for ${lot.item_number}, lot ${lot.lot_number}`).toBe('0');
    expect(lot.lot_status_code, `Lot ${lot.lot_number} must be unheld before sales entry`).toBe('');
  }
});

Then('the workflow sessions are isolated and ready for their processes', async ({ page }) => {
  await holds(page).verify_ready();
});

Given('I have a configured hold code and branch plant for password lookup', async ({ page }) => {
  otc48_state(page).hold_input = read_hold_process_test_data();
});

Given('I have a configured existing order, hold code and branch plant for hold release', async ({ page }) => {
  otc48_state(page).hold_input = read_hold_process_test_data(true);
});

When('I look up the configured hold password in the secondary session', async ({ page }) => {
  const { hold_code: hold_code, branch_plant: branch_plant } = hold_input(page);
  await holds(page).lookup_password(hold_code, branch_plant);
});

Then('the retrieved hold password is available for release', async ({ page }) => {
  const { hold_code: hold_code, branch_plant: branch_plant } = hold_input(page);
  holds(page).verify_password_available(hold_code, branch_plant);
});

When('I release the captured order holds in the main session using the secondary session passwords', async ({ page }) => {
  const { result, data } = otc48_state(page);
  if (!result || !data) throw new Error('Finish and record Sales Order Entry before releasing its holds.');
  await holds(page).release(result, data.header.branch_plant);
});

Then('all captured order holds are verified as released', async ({ page }) => {
  const { result } = otc48_state(page);
  if (!result) throw new Error('No created order is available to verify.');
  holds(page).verify_released(result);
});

When('I release the configured order hold in the main session using the retrieved password', async ({ page }) => {
  const { order_number: order_number, hold_code: hold_code, branch_plant: branch_plant } = hold_input(page);
  await holds(page).release({ order_number: order_number, hold_codes: [hold_code] }, branch_plant);
});

Then('the configured order hold is verified as released', async ({ page }) => {
  const { order_number: order_number, hold_code: hold_code } = hold_input(page);
  holds(page).verify_released({ order_number: order_number, hold_codes: [hold_code] });
});

Then('I close the hold applications using their Close buttons', async ({ page }) => {
  // Main-session release closes its inquiry after verification; this joins the
  // secondary lookups and closes that inquiry before browser-session cleanup.
  await holds(page).wait_for_passwords();
});

Then('I close the secondary and third JDE sessions', async ({ page }) => {
  await holds(page).wait_for_passwords();
  await holds(page).close();
});

// Also runs when a scenario fails, so the secondary login cannot outlive its test.
After(async ({ page }) => {
  await otc48_state(page).holds?.close();
});


