// File role: Binds OTC48 BDD steps to workflow code in 09_confirm_load.step.ts.

import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { ConfirmLoadPage } from '../pages/otc/48/09_confirm_load';
import { read_confirm_load_number } from '../utils/excel_reader';
import { otc48_state } from './02_sales_order_entry.step';

const { Given, When, Then } = createBdd();

Given('I have a configured existing load for confirmation', async ({ page }) => {
  otc48_state(page).confirm_load_number = read_confirm_load_number();
});

When('I confirm the current load in the main session', async ({ page }) => {
  const state = otc48_state(page);
  const load_number = state.load_build_result?.load_number || state.confirm_load_number;
  if (!load_number) throw new Error('Provide a current load number before confirming the load.');
  state.confirm_load_result = await new ConfirmLoadPage(page).confirm(load_number);
});

Then('the load confirmation is submitted and its application is closed', async ({ page }) => {
  const state = otc48_state(page);
  expect(state.confirm_load_result).toMatchObject({
    load_number: state.load_build_result?.load_number || state.confirm_load_number, confirmation_submitted: true,
  });
});
