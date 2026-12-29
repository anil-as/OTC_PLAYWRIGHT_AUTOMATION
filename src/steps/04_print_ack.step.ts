// File role: Binds OTC48 BDD steps to workflow code in 04_print_ack.step.ts.

import { createBdd } from 'playwright-bdd';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PrintAckPage } from '../pages/otc/48/04_print_ack';
import { read_print_ack_order_number } from '../utils/excel_reader';
import { otc48_state, selected_report_cases } from './02_sales_order_entry.step';

const { Given, When, Then } = createBdd();

When('I print acknowledgments for all selected orders using List of Values when needed', async ({ page }) => {
  const orders = selected_report_cases(page).map(entry => {
    const number = entry.result?.order_number || entry.ack_order_number;
    if (!number) throw new Error('Every selected case requires an acknowledged sales order before Print ACK.');
    return number;
  });
  otc48_state(page).acknowledgment_batch_result = await new PrintAckPage(page).print_acknowledgments(orders);
});

Then('acknowledgment submission covers every selected order', async ({ page }) => {
  expect(otc48_state(page).acknowledgment_batch_result?.order_numbers)
    .toEqual(selected_report_cases(page).map(entry => entry.result?.order_number || entry.ack_order_number));
});

function ack(page: Page) {
  const process = otc48_state(page).ack;
  if (!process) throw new Error('Open Batch Versions before printing the acknowledgment.');
  return process;
}

function current_order(page: Page) {
  const state = otc48_state(page);
  const order_number = state.result?.order_number || state.ack_order_number;
  if (!order_number) throw new Error('Create a sales order or configure an existing order before acknowledgment printing.');
  return order_number;
}

Given('I have a configured existing sales order for acknowledgment printing', async ({ page }) => {
  otc48_state(page).ack_order_number = read_print_ack_order_number();
});

When('I open Batch Versions in the main session', async ({ page }) => {
  const process = new PrintAckPage(page);
  otc48_state(page).ack = process;
  await process.open();
});

When('I select the configured acknowledgment program and version', async ({ page }) => {
  await ack(page).select_version();
});

When('I enable Data Selection and submit the selected acknowledgment version', async ({ page }) => {
  await ack(page).open_data_selection();
});

When('I set the acknowledgment order-number literal to the current sales order', async ({ page }) => {
  await ack(page).set_order_number(current_order(page));
});

When('I submit the acknowledgment using the configured printer settings', async ({ page }) => {
  await ack(page).submit();
});

Then('the acknowledgment is submitted for the current sales order', async ({ page }) => {
  ack(page).verify_submitted(current_order(page));
});

Then('I close Batch Versions using its Close button', async ({ page }) => {
  await ack(page).close();
});
