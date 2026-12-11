// Full workflow and independent process tests share actions in this file.
// Each test receives its own browser page and authenticated session.
import { test, expect, type Page } from '@playwright/test';
import { JdeSession } from '../../../src/common/session';
import { SalesOrderEntryPage } from '../../../src/pages/OTC/48/02_SALES_ORDER_ENTRY';
import { HoldProcess } from '../../../src/pages/OTC/48/03_HOLD_PROCESS';
import { PrintAckPage } from '../../../src/pages/OTC/48/04_PRINT_ACK';
import { LoadBuildPage } from '../../../src/pages/OTC/48/05_LOAD_BUILD';
import { ApproveLoadPage } from '../../../src/pages/OTC/48/06_APPROVE_LOAD';
import { TrailerSealPage } from '../../../src/pages/OTC/48/07_TRAILER_SEAL';
import { PickConfirmPage } from '../../../src/pages/OTC/48/08_PICK_CONFIRM';
import { ConfirmLoadPage } from '../../../src/pages/OTC/48/09_CONFIRM_LOAD';
import { FreightUpdatePage } from '../../../src/pages/OTC/48/10_FREIGHT_UPDATE';
import { runInvoiceReports } from '../../../src/workflows/OTC/48/freightReports';
import { runWorkflowBatch } from '../../../src/workflows/OTC/48/batch';
import { InvoiceEditPage } from '../../../src/pages/OTC/48/13_INVOICE_EDIT';
import { SalesUpdatePage } from '../../../src/pages/OTC/48/15_SALES_UPDATE';
import type { SalesOrderTestData } from '../../../src/config/OTC/48.config';
import type { LotRequirement } from '../../../src/utils/LotPreparation';
import { readWorkflowTestCases, readSalesOrderTestData, readHoldProcessTestData, readPrintAckOrderNumber, readTrailerSealInput, readTrailerSealLoadNumber, readLoadBuildOrderNumber, readLoadBuildTestData, readPickConfirmOrderNumber, readConfirmLoadNumber } from '../../../src/utils/excelReader';
import { LoadingPage } from '../../../src/utils/Loading';

async function login(page: Page) {
  await test.step('Log in and wait for the JDE dashboard', async () => {
    await new JdeSession(page).login();
  });
}

async function salesOrderEntry(page: Page, data: SalesOrderTestData = readSalesOrderTestData(), onHold?: (code: string) => Promise<void>, beforeLotEntry?: (requirement: LotRequirement) => Promise<void>, beforeOrderSubmit?: () => Promise<void>) {
  return await test.step('02 - Sales Order Entry', async () => {
    // The returned order number and hold codes are available to subsequent processes.
    return await new SalesOrderEntryPage(page, onHold, beforeLotEntry, beforeOrderSubmit).enterSalesOrder(data);
  });
}

async function withHoldSessions(page: Page, work: (holds: HoldProcess) => Promise<void>) {
  const holds = new HoldProcess(page);
  let failed = false;
  try {
    const data = readSalesOrderTestData();
    await test.step('01 - Prepare JDE sessions and lot stock', () => holds.start(data, true));
    await work(holds);
    await holds.waitForPreparation();
    await test.info().attach('lot-preparation', {
      body: JSON.stringify(holds.getLotPreparationResults(), null, 2), contentType: 'application/json',
    });

    await test.step('Finish password lookups and close the secondary hold application using Close', () => holds.waitForPasswords());
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    try {
      await holds.close();
    } catch (error) {
      // Keep the original lookup/workflow failure when browser teardown also fails.
      if (!failed) throw error;
      console.error('[Secondary Session] Cleanup also failed after the workflow error.');
    }
  }
}

async function printAcknowledgment(page: Page, orderNumber: string) {
  return await test.step('04 - Print sales order acknowledgment (main session)', () =>
    new PrintAckPage(page).printAcknowledgment(orderNumber));
}

// Full runs execute each process for every Excel TestNo before advancing.
test('Preview Excel workflow selection without JDE transactions', { tag: '@selection' }, async () => {
  readWorkflowTestCases();
});

test('Execute the OTC 48 workflow', { tag: '@workflow' }, async ({ page }) => {
  const cases = readWorkflowTestCases();
  console.info(`[Workflow] Selected ${cases.length} TestNo(s): ${cases.map(entry => entry.data.testNo).join(', ')}.`);
  test.setTimeout(900_000 * cases.length);
  await runWorkflowBatch(page, cases, (name, action) => test.step(name, action), async (name, value) => {
    await test.info().attach(name, { body: JSON.stringify(value, null, 2), contentType: 'application/json' });
  });
});

// npm run login selects only this authentication check.
test('Log into JD Edwards', { tag: '@login' }, async ({ page }) => {
  await login(page);
});

test('Prepare main, secondary and third JDE sessions', { tag: '@sessions' }, async ({ page }) => {
  await withHoldSessions(page, async holds => {
    await test.step('Verify session isolation and process readiness', () => holds.verifyReady());
  });
});

// Independent sales entry also prepares the secondary session for hold warnings.
test('Sales Order Entry', { tag: '@sales' }, async ({ page }) => {
  const data = readSalesOrderTestData();
  await withHoldSessions(page, async holds => {
    await salesOrderEntry(page, data, async code => holds.queuePasswordLookup(code, data.header.branchPlant), requirement => holds.waitForLot(requirement), () => holds.waitForPreparation());
  });
});

test('Look up a hold password in the secondary session', { tag: '@hold-password' }, async ({ page }) => {
  const { holdCode, branchPlant } = readHoldProcessTestData();
  await withHoldSessions(page, async holds => {
    await test.step('Look up the configured hold password', () => holds.lookupPassword(holdCode, branchPlant));
  });
});

test('Release an existing order hold in the main session', { tag: '@hold-release' }, async ({ page }) => {
  const { orderNumber, holdCode, branchPlant } = readHoldProcessTestData(true);
  await withHoldSessions(page, async holds => {
    await test.step('Look up the configured hold password', () => holds.lookupPassword(holdCode, branchPlant));
    const order = { orderNumber, holdCodes: [holdCode] };
    await test.step('Release and verify the configured order hold', async () => {
      await holds.release(order, branchPlant);
      holds.verifyReleased(order);
    });
  });
});

test('Print an existing sales order acknowledgment in the main session', { tag: '@print-ack' }, async ({ page }) => {
  const orderNumber = readPrintAckOrderNumber();
  await login(page);
  await printAcknowledgment(page, orderNumber);
});

// Standalone processes use the same config, page classes and input validation as the workflow.
test('Build and approve a load for an existing sales order', { tag: '@load-process' }, async ({ page }) => {
  const orderNumber = readLoadBuildOrderNumber();
  const input = readLoadBuildTestData();
  await login(page);
  const load = await test.step('Build a load for the configured order', () => new LoadBuildPage(page).build(orderNumber, input));
  expect(load.orderNumber).toBe(orderNumber);
  expect(load.loadNumber).toMatch(/^\d+$/);
  const approval = await test.step('Tender, accept and approve the built load', () => new ApproveLoadPage(page).approve(load.loadNumber));
  expect(approval).toMatchObject({ loadNumber: load.loadNumber, approvalSubmitted: true });
  await new LoadingPage(page).verifyDashboardLoaded();
  await test.info().attach('load-and-approval', {
    body: JSON.stringify({ load, approval }, null, 2), contentType: 'application/json',
  });
});

test('Add trailer and seal information to an existing load', { tag: '@trailer-seal' }, async ({ page }) => {
  const loadNumber = readTrailerSealLoadNumber();
  const input = readTrailerSealInput();
  await login(page);
  const result = await test.step('Save trailer and seal information for the configured load', () =>
    new TrailerSealPage(page).add(loadNumber, input));
  expect(result).toEqual({ loadNumber, ...input, saveSubmitted: true });
  await test.info().attach('trailer-and-seal', {
    body: JSON.stringify(result, null, 2), contentType: 'application/json',
  });
});

test('Confirm all pending picks for an existing sales order', { tag: '@pick-confirm' }, async ({ page }) => {
  const orderNumber = readPickConfirmOrderNumber();
  await login(page);
  const result = await test.step('Find and confirm picks until no pending rows remain', () =>
    new PickConfirmPage(page).confirm(orderNumber));
  expect(result).toMatchObject({ orderNumber, allPicksConfirmed: true });
  await test.info().attach('pick-confirmation', {
    body: JSON.stringify(result, null, 2), contentType: 'application/json',
  });
});

test('Confirm an existing load in the main session', { tag: '@confirm-load' }, async ({ page }) => {
  const loadNumber = readConfirmLoadNumber();
  await login(page);
  const result = await test.step('Confirm the configured load and refresh the inquiry', () =>
    new ConfirmLoadPage(page).confirm(loadNumber));
  expect(result).toMatchObject({ loadNumber, confirmationSubmitted: true });
  await test.info().attach('load-confirmation', {
    body: JSON.stringify(result, null, 2), contentType: 'application/json',
  });
});

test('Submit Freight Update for an existing load', { tag: '@freight-update' }, async ({ page }) => {
  const shipTo = readSalesOrderTestData().header.shipTo;
  const loadNumber = process.env.OTC48_FREIGHT_LOAD_NUMBER?.trim() || '';
  if (!/^\d+$/.test(loadNumber)) throw new Error('Set OTC48_FREIGHT_LOAD_NUMBER for standalone Freight Update.');
  await login(page);
  const result = await new FreightUpdatePage(page).run({ shipTo, loadNumber });
  await test.info().attach('freight-update', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
});

function invoiceOrderNumber() {
  const order = process.env.OTC48_INVOICE_ORDER_NUMBER?.trim() || '';
  if (!/^\d+$/.test(order)) throw new Error('Set OTC48_INVOICE_ORDER_NUMBER for standalone invoice commands.');
  return order;
}

test('Submit Sales Update for an existing order in the main session', { tag: '@sales-update' }, async ({ page }) => {
  const orderNumber = process.env.OTC48_SALES_UPDATE_ORDER_NUMBER?.trim() || '';
  if (!/^\d+$/.test(orderNumber)) throw new Error('Set OTC48_SALES_UPDATE_ORDER_NUMBER for standalone Sales Update.');
  await login(page);
  const result = await new SalesUpdatePage(page).run(orderNumber);
  await test.info().attach('sales-update', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
});

test('Submit Invoice Edit for an existing order in the secondary session', { tag: '@invoice-edit' }, async ({ browser }) => {
  const order = invoiceOrderNumber();
  const context = await browser.newContext();
  try {
    const secondary = await context.newPage();
    await new JdeSession(secondary).login('secondary');
    const result = await new InvoiceEditPage(secondary).run(order);
    await test.info().attach('invoice-edit', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
  } finally {
    await context.close();
  }
});

// Printing always includes the edit dependency; never bypass it in a standalone command.
test('Edit and print a domestic invoice for an existing order', { tag: ['@invoice-reports', '@print-invoice-domestic'] }, async ({ page, browser }) => {
  const order = invoiceOrderNumber();
  const context = await browser.newContext();
  try {
    const secondary = await context.newPage();
    const logins = await Promise.allSettled([login(page), new JdeSession(secondary).login('secondary')]);
    for (const outcome of logins) if (outcome.status === 'rejected') throw outcome.reason;
    const results = await runInvoiceReports(page, secondary, order, (name, action) => test.step(name, action));
    await test.info().attach('invoice-reports', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
  } finally {
    await context.close();
  }
});
