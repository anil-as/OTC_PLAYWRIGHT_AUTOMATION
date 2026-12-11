import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { PickConfirmPage } from '../pages/OTC/48/08_PICK_CONFIRM';
import { readPickConfirmOrderNumber } from '../utils/excelReader';
import { otc48State } from './02_SALES_ORDER_ENTRY.step';

const { Given, When, Then } = createBdd();

Given('I have a configured existing sales order for pick confirmation', async ({ page }) => {
  otc48State(page).pickConfirmOrderNumber = readPickConfirmOrderNumber();
});

When('I confirm pending picks for the current sales order until Find returns no records', async ({ page }) => {
  const state = otc48State(page);
  const orderNumber = state.result?.orderNumber || state.pickConfirmOrderNumber;
  if (!orderNumber) throw new Error('Provide a current sales order before pick confirmation.');
  state.pickConfirmResult = await new PickConfirmPage(page).confirm(orderNumber);
});

Then('all picks for the current sales order are confirmed and the application is closed', async ({ page }) => {
  const state = otc48State(page);
  expect(state.pickConfirmResult).toMatchObject({
    orderNumber: state.result?.orderNumber || state.pickConfirmOrderNumber, allPicksConfirmed: true,
  });
});
