import { createBdd } from 'playwright-bdd';
import { expect, type Page } from '@playwright/test';
import { LoadBuildPage } from '../pages/OTC/48/05_LOAD_BUILD';
import { otc48State } from './02_SALES_ORDER_ENTRY.step';
import { readLoadBuildOrderNumber, readLoadBuildTestData } from '../utils/excelReader';

const { Given, When, Then } = createBdd();

function currentOrder(page: Page) {
  const state = otc48State(page);
  const orderNumber = state.result?.orderNumber || state.loadBuildOrderNumber;
  if (!orderNumber) throw new Error('Create a sales order or configure an existing order before building its load.');
  return orderNumber;
}

Given('I have a configured existing sales order for load building', async ({ page }) => {
  otc48State(page).loadBuildOrderNumber = readLoadBuildOrderNumber();
});

Given('I load and validate Load Build inputs from the selected Excel header', async ({ page }) => {
  otc48State(page).loadBuildInput = readLoadBuildTestData();
});

When('I build a load for the current sales order in the main session', async ({ page }) => {
  const state = otc48State(page);
  const input = state.data?.loadBuild || state.loadBuildInput;
  if (!input) throw new Error('Load and validate Excel Load Build inputs before building the load.');
  state.loadBuildResult = await new LoadBuildPage(page).build(currentOrder(page), input);
});

Then('a load number is recorded for the current sales order', async ({ page }) => {
  const result = otc48State(page).loadBuildResult;
  expect(result?.orderNumber, 'Load must belong to the current sales order').toBe(currentOrder(page));
  expect(result?.loadNumber, 'JDE must provide a numeric load number').toMatch(/^\d+$/);
});
