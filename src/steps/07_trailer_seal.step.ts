// File role: Binds OTC48 BDD steps to workflow code in 07_trailer_seal.step.ts.

import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { TrailerSealPage } from '../pages/otc/48/07_trailer_seal';
import { read_trailer_seal_input, read_trailer_seal_load_number } from '../utils/excel_reader';
import { otc48_state } from './02_sales_order_entry.step';

const { Given, When, Then } = createBdd();

Given('I have a configured existing load for trailer and seal information', async ({ page }) => {
  otc48_state(page).trailer_seal_load_number = read_trailer_seal_load_number();
});

Given('I load and validate the trailer and seal inputs', async ({ page }) => {
  otc48_state(page).trailer_seal_input = read_trailer_seal_input();
});

When('I add trailer and seal information for the current load in the main session', async ({ page }) => {
  const state = otc48_state(page);
  const load_number = state.load_build_result?.load_number || state.trailer_seal_load_number;
  if (!load_number) throw new Error('Provide a current load number before adding trailer/seal information.');
  if (!state.trailer_seal_input) throw new Error('Load and validate trailer/seal inputs first.');
  state.trailer_seal_result = await new TrailerSealPage(page).add(load_number, state.trailer_seal_input);
});

Then('the trailer and seal save is submitted for the current load', async ({ page }) => {
  const state = otc48_state(page);
  expect(state.trailer_seal_result).toEqual({
    load_number: state.load_build_result?.load_number || state.trailer_seal_load_number,
    trailer_id: state.trailer_seal_input?.trailer_id,
    seal_number: state.trailer_seal_input?.seal_number,
    save_submitted: true,
  });
});
