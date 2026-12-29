// File role: Binds OTC48 BDD steps to workflow code in 08_pick_confirm.step.ts.

import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { PickConfirmPage } from '../pages/otc/48/08_pick_confirm';
import { read_pick_confirm_order_number } from '../utils/excel_reader';
import { otc48_state } from './02_sales_order_entry.step';

const { Given, When, Then } = createBdd();

Given('I have a configured existing sales order for pick confirmation', async ({ page }) => {
  otc48_state(page).pick_confirm_order_number = read_pick_confirm_order_number();
});

When('I confirm pending picks for the current sales order until Find returns no records', async ({ page }) => {
  const state = otc48_state(page);
  const order_number = state.result?.order_number || state.pick_confirm_order_number;
  if (!order_number) throw new Error('Provide a current sales order before pick confirmation.');
  state.pick_confirm_result = await new PickConfirmPage(page).confirm(order_number);
});

Then('all picks for the current sales order are confirmed and the application is closed', async ({ page }) => {
  const state = otc48_state(page);
  expect(state.pick_confirm_result).toMatchObject({
    order_number: state.result?.order_number || state.pick_confirm_order_number, all_picks_confirmed: true,
  });
});
