// File role: Runs the live OTC48 Playwright workflow entry point.

import { run_selected_processes } from '../../../src/workflows/otc/48/selected_processes';
import { parse_run_selection } from '../../../src/workflows/otc/48/run_selection';
// Full workflow and independent process tests share actions in this file.
// Each test receives its own browser page and authenticated session.
import { test, expect, type Page } from '@playwright/test';
import { JdeSession } from '../../../src/common/session';
import { SalesOrderEntryPage } from '../../../src/pages/otc/48/02_sales_order_entry';
import { HoldProcess } from '../../../src/pages/otc/48/03_hold_process';
import { PrintAckPage } from '../../../src/pages/otc/48/04_print_ack';
import { LoadBuildPage } from '../../../src/pages/otc/48/05_load_build';
import { ApproveLoadPage } from '../../../src/pages/otc/48/06_approve_load';
import { TrailerSealPage } from '../../../src/pages/otc/48/07_trailer_seal';
import { PickConfirmPage } from '../../../src/pages/otc/48/08_pick_confirm';
import { ConfirmLoadPage } from '../../../src/pages/otc/48/09_confirm_load';
import { FreightUpdatePage } from '../../../src/pages/otc/48/10_freight_update';
import { run_invoice_reports } from '../../../src/workflows/otc/48/freight_reports';
import { run_workflow_batch } from '../../../src/workflows/otc/48/batch';
import { InvoiceEditPage } from '../../../src/pages/otc/48/13_invoice_edit';
import { SalesUpdatePage } from '../../../src/pages/otc/48/15_sales_update';
import type { SalesOrderTestData } from '../../../src/config/otc/48.config';
import type { LotRequirement } from '../../../src/utils/lot_preparation';
import { read_workflow_test_cases, read_sales_order_test_data, read_hold_process_test_data, read_print_ack_order_number, read_trailer_seal_input, read_trailer_seal_load_number, read_load_build_order_number, read_load_build_test_data, read_pick_confirm_order_number, read_confirm_load_number } from '../../../src/utils/excel_reader';
import { LoadingPage } from '../../../src/utils/loading';

test('JDE login page is reachable without authentication', { tag: '@connection_check' }, async ({ page }) => {
  await new JdeSession(page).verify_login_page();
});

async function login(page: Page) {
  await test.step('Log in and wait for the JDE dashboard', async () => {
    await new JdeSession(page).login();
  });
}

async function sales_order_entry(page: Page, data: SalesOrderTestData = read_sales_order_test_data(), on_hold?: (code: string) => Promise<void>, before_lot_entry?: (requirement: LotRequirement) => Promise<void>, before_order_submit?: () => Promise<void>) {
  return await test.step('02 - Sales Order Entry', async () => {
    // The returned order number and hold codes are available to subsequent processes.
    return await new SalesOrderEntryPage(page, on_hold, before_lot_entry, before_order_submit).enter_sales_order(data);
  });
}

async function with_hold_sessions(page: Page, work: (holds: HoldProcess) => Promise<void>) {
  const holds = new HoldProcess(page);
  let failed = false;
  try {
    const data = read_sales_order_test_data();
    await test.step('01 - Prepare JDE sessions and lot stock', () => holds.start(data, true));
    await work(holds);
    await holds.wait_for_preparation();
    await test.info().attach('lotPreparation', {
      body: JSON.stringify(holds.get_lot_preparation_results(), null, 2), contentType: 'application/json',
    });

    await test.step('Finish password lookups and close the secondary hold application using Close', () => holds.wait_for_passwords());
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

async function print_acknowledgment(page: Page, order_number: string) {
  return await test.step('04 - Print sales order acknowledgment (main session)', () =>
    new PrintAckPage(page).print_acknowledgment(order_number));
}

// Full runs execute each process for every Excel TestNo before advancing.
test('Preview Excel workflow selection without JDE transactions', { tag: '@selection' }, async () => {
  read_workflow_test_cases();
});

test('Execute the OTC 48 workflow', { tag: '@workflow' }, async ({ page }) => {
  const cases = read_workflow_test_cases();
  console.info(`[Workflow] Selected ${cases.length} TestNo(s): ${cases.map(entry => entry.data.test_no).join(', ')}.`);
  test.setTimeout(900_000 * cases.length);
  await run_workflow_batch(page, cases, (name, action) => test.step(name, action), async (name, value) => {
    await test.info().attach(name, { body: JSON.stringify(value, null, 2), contentType: 'application/json' });
  });
});

// npm run login selects only this authentication check.
test('Log into JD Edwards', { tag: '@login' }, async ({ page }) => {
  await login(page);
});

test('Prepare main, secondary and third JDE sessions', { tag: '@sessions' }, async ({ page }) => {
  await with_hold_sessions(page, async holds => {
    await test.step('Verify session isolation and process readiness', () => holds.verify_ready());
  });
});

// Independent sales entry also prepares the secondary session for hold warnings.
test('Sales Order Entry', { tag: '@sales' }, async ({ page }) => {
  const data = read_sales_order_test_data();
  await with_hold_sessions(page, async holds => {
    await sales_order_entry(page, data, async code => holds.queue_password_lookup(code, data.header.branch_plant), requirement => holds.wait_for_lot(requirement), () => holds.wait_for_preparation());
  });
});

test('Look up a hold password in the secondary session', { tag: '@hold_password' }, async ({ page }) => {
  const { hold_code: hold_code, branch_plant: branch_plant } = read_hold_process_test_data();
  await with_hold_sessions(page, async holds => {
    await test.step('Look up the configured hold password', () => holds.lookup_password(hold_code, branch_plant));
  });
});

test('Release an existing order hold in the main session', { tag: '@hold_release' }, async ({ page }) => {
  const { order_number: order_number, hold_code: hold_code, branch_plant: branch_plant } = read_hold_process_test_data(true);
  await with_hold_sessions(page, async holds => {
    await test.step('Look up the configured hold password', () => holds.lookup_password(hold_code, branch_plant));
    const order = { order_number: order_number, hold_codes: [hold_code] };
    await test.step('Release and verify the configured order hold', async () => {
      await holds.release(order, branch_plant);
      holds.verify_released(order);
    });
  });
});

test('Print an existing sales order acknowledgment in the main session', { tag: '@print_ack' }, async ({ page }) => {
  const order_number = read_print_ack_order_number();
  await login(page);
  await print_acknowledgment(page, order_number);
});

// Standalone processes use the same config, page classes and input validation as the workflow.
test('Build and approve a load for an existing sales order', { tag: '@load_process' }, async ({ page }) => {
  const order_number = read_load_build_order_number();
  const input = read_load_build_test_data();
  await login(page);
  const load = await test.step('Build a load for the configured order', () => new LoadBuildPage(page).build(order_number, input));
  expect(load.order_number).toBe(order_number);
  expect(load.load_number).toMatch(/^\d+$/);
  const approval = await test.step('Tender, accept and approve the built load', () => new ApproveLoadPage(page).approve(load.load_number));
  expect(approval).toMatchObject({ load_number: load.load_number, approval_submitted: true });
  await new LoadingPage(page).verify_dashboard_loaded();
  await test.info().attach('load-and-approval', {
    body: JSON.stringify({ load, approval }, null, 2), contentType: 'application/json',
  });
});

test('Add trailer and seal information to an existing load', { tag: '@trailer_seal' }, async ({ page }) => {
  const load_number = read_trailer_seal_load_number();
  const input = read_trailer_seal_input();
  await login(page);
  const result = await test.step('Save trailer and seal information for the configured load', () =>
    new TrailerSealPage(page).add(load_number, input));
  expect(result).toEqual({ load_number: load_number, ...input, save_submitted: true });
  await test.info().attach('trailer-and-seal', {
    body: JSON.stringify(result, null, 2), contentType: 'application/json',
  });
});

test('Confirm all pending picks for an existing sales order', { tag: '@pick_confirm' }, async ({ page }) => {
  const order_number = read_pick_confirm_order_number();
  await login(page);
  const result = await test.step('Find and confirm picks until no pending rows remain', () =>
    new PickConfirmPage(page).confirm(order_number));
  expect(result).toMatchObject({ order_number: order_number, all_picks_confirmed: true });
  await test.info().attach('pick-confirmation', {
    body: JSON.stringify(result, null, 2), contentType: 'application/json',
  });
});

test('Confirm an existing load in the main session', { tag: '@confirm_load' }, async ({ page }) => {
  const load_number = read_confirm_load_number();
  await login(page);
  const result = await test.step('Confirm the configured load and refresh the inquiry', () =>
    new ConfirmLoadPage(page).confirm(load_number));
  expect(result).toMatchObject({ load_number: load_number, confirmation_submitted: true });
  await test.info().attach('load-confirmation', {
    body: JSON.stringify(result, null, 2), contentType: 'application/json',
  });
});

test('Submit Freight Update for an existing load', { tag: '@freight_update' }, async ({ page }) => {
  const ship_to = read_sales_order_test_data().header.ship_to;
  const load_number = process.env.OTC48_FREIGHT_LOAD_NUMBER?.trim() || '';
  if (!/^\d+$/.test(load_number)) throw new Error('Set OTC48_FREIGHT_LOAD_NUMBER for standalone Freight Update.');
  await login(page);
  const result = await new FreightUpdatePage(page).run({ ship_to: ship_to, load_number: load_number });
  await test.info().attach('freight_update', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
});

function invoice_order_number() {
  const order = process.env.OTC48_INVOICE_ORDER_NUMBER?.trim() || '';
  if (!/^\d+$/.test(order)) throw new Error('Set OTC48_INVOICE_ORDER_NUMBER for standalone invoice commands.');
  return order;
}

test('Submit Sales Update for an existing order in the main session', { tag: '@sales_update' }, async ({ page }) => {
  const order_number = process.env.OTC48_SALES_UPDATE_ORDER_NUMBER?.trim() || '';
  if (!/^\d+$/.test(order_number)) throw new Error('Set OTC48_SALES_UPDATE_ORDER_NUMBER for standalone Sales Update.');
  await login(page);
  const result = await new SalesUpdatePage(page).run(order_number);
  await test.info().attach('sales_update', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
});

test('Submit Invoice Edit for an existing order in the secondary session', { tag: '@invoice_edit' }, async ({ browser }) => {
  const order = invoice_order_number();
  const context = await browser.newContext();
  try {
    const secondary = await context.newPage();
    await new JdeSession(secondary).login('secondary');
    const result = await new InvoiceEditPage(secondary).run(order);
    await test.info().attach('invoice_edit', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
  } finally {
    await context.close();
  }
});

// Printing always includes the edit dependency; never bypass it in a standalone command.
test('Edit and print a domestic invoice for an existing order', { tag: ['@invoice_reports', '@print_invoice_domestic'] }, async ({ page, browser }) => {
  const order = invoice_order_number();
  const context = await browser.newContext();
  try {
    const secondary = await context.newPage();
    const logins = await Promise.allSettled([login(page), new JdeSession(secondary).login('secondary')]);
    for (const outcome of logins) if (outcome.status === 'rejected') throw outcome.reason;
    const results = await run_invoice_reports(page, secondary, order, (name, action) => test.step(name, action));
    await test.info().attach('invoice_reports', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
  } finally {
    await context.close();
  }
});

// The desktop passes validated case mappings through the environment, never executable commands.
test('Execute selected OTC 48 processes', { tag: '@selected_processes' }, async ({ page }) => {
  const selection = parse_run_selection(JSON.parse(process.env.OTC48_RUN_SELECTION || '{}'));
  if (!selection.steps) throw new Error('Select the processes to run.');
  const cases = read_workflow_test_cases();
  test.setTimeout(900_000 * cases.length);
  await run_selected_processes(page, cases, selection, (name, action) => test.step(name, action), async (name, value) => {
    await test.info().attach(name, { body: JSON.stringify(value, null, 2), contentType: 'application/json' });
  });
});
