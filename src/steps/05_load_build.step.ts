// File role: Binds OTC48 BDD steps to workflow code in 05_load_build.step.ts.

import { createBdd } from 'playwright-bdd';
import { expect, type Page } from '@playwright/test';
import { LoadBuildPage } from '../pages/otc/48/05_load_build';
import { otc48_state } from './02_sales_order_entry.step';
import { read_load_build_order_number, read_load_build_test_data } from '../utils/excel_reader';

const { Given, When, Then } = createBdd();

function current_order(page: Page) {
  const state = otc48_state(page);
  const order_number = state.result?.order_number || state.load_build_order_number;
  if (!order_number) throw new Error('Create a sales order or configure an existing order before building its load.');
  return order_number;
}

Given('I have a configured existing sales order for load building', async ({ page }) => {
  otc48_state(page).load_build_order_number = read_load_build_order_number();
});

Given('I load and validate Load Build inputs from the selected Excel header', async ({ page }) => {
  otc48_state(page).load_build_input = read_load_build_test_data();
});

When('I build a load for the current sales order in the main session', async ({ page }) => {
  const state = otc48_state(page);
  const input = state.data?.load_build || state.load_build_input;
  if (!input) throw new Error('Load and validate Excel Load Build inputs before building the load.');
  state.load_build_result = await new LoadBuildPage(page).build(current_order(page), input);
});

Then('a load number is recorded for the current sales order', async ({ page }) => {
  const result = otc48_state(page).load_build_result;
  expect(result?.order_number, 'Load must belong to the current sales order').toBe(current_order(page));
  expect(result?.load_number, 'JDE must provide a numeric load number').toMatch(/^\d+$/);
});
