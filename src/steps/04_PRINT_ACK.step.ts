import { createBdd } from 'playwright-bdd';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PrintAckPage } from '../pages/OTC/48/04_PRINT_ACK';
import { readPrintAckOrderNumber } from '../utils/excelReader';
import { otc48State, selectedReportCases } from './02_SALES_ORDER_ENTRY.step';

const { Given, When, Then } = createBdd();

When('I print acknowledgments for all selected orders using List of Values when needed', async ({ page }) => {
  const orders = selectedReportCases(page).map(entry => {
    const number = entry.result?.orderNumber || entry.ackOrderNumber;
    if (!number) throw new Error('Every selected case requires an acknowledged sales order before Print ACK.');
    return number;
  });
  otc48State(page).acknowledgmentBatchResult = await new PrintAckPage(page).printAcknowledgments(orders);
});

Then('acknowledgment submission covers every selected order', async ({ page }) => {
  expect(otc48State(page).acknowledgmentBatchResult?.orderNumbers)
    .toEqual(selectedReportCases(page).map(entry => entry.result?.orderNumber || entry.ackOrderNumber));
});

function ack(page: Page) {
  const process = otc48State(page).ack;
  if (!process) throw new Error('Open Batch Versions before printing the acknowledgment.');
  return process;
}

function currentOrder(page: Page) {
  const state = otc48State(page);
  const orderNumber = state.result?.orderNumber || state.ackOrderNumber;
  if (!orderNumber) throw new Error('Create a sales order or configure an existing order before acknowledgment printing.');
  return orderNumber;
}

Given('I have a configured existing sales order for acknowledgment printing', async ({ page }) => {
  otc48State(page).ackOrderNumber = readPrintAckOrderNumber();
});

When('I open Batch Versions in the main session', async ({ page }) => {
  const process = new PrintAckPage(page);
  otc48State(page).ack = process;
  await process.open();
});

When('I select the configured acknowledgment program and version', async ({ page }) => {
  await ack(page).selectVersion();
});

When('I enable Data Selection and submit the selected acknowledgment version', async ({ page }) => {
  await ack(page).openDataSelection();
});

When('I set the acknowledgment order-number literal to the current sales order', async ({ page }) => {
  await ack(page).setOrderNumber(currentOrder(page));
});

When('I submit the acknowledgment using the configured printer settings', async ({ page }) => {
  await ack(page).submit();
});

Then('the acknowledgment is submitted for the current sales order', async ({ page }) => {
  ack(page).verifySubmitted(currentOrder(page));
});

Then('I close Batch Versions using its Close button', async ({ page }) => {
  await ack(page).close();
});
