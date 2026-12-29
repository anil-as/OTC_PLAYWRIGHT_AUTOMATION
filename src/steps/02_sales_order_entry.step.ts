// File role: Binds OTC48 BDD steps to workflow code in 02_sales_order_entry.step.ts.

import { createBdd } from 'playwright-bdd';
import type { Page } from '@playwright/test';
import type { LoadBuildInput, SalesOrderTestData, TrailerSealInput } from '../config/otc/48.config';
import { otc48_config } from '../config/otc/48.config';
import { SalesOrderEntryPage, type SalesOrderResult } from '../pages/otc/48/02_sales_order_entry';
import { read_sales_order_test_data } from '../utils/excel_reader';
import type { HoldProcess } from '../pages/otc/48/03_hold_process';
import type { PrintAckPage } from '../pages/otc/48/04_print_ack';
import type { LoadBuildResult } from '../pages/otc/48/05_load_build';
import type { ApproveLoadPage, ApproveLoadResult } from '../pages/otc/48/06_approve_load';
import type { TrailerSealResult } from '../pages/otc/48/07_trailer_seal';
import type { PickConfirmResult } from '../pages/otc/48/08_pick_confirm';
import type { ConfirmLoadResult } from '../pages/otc/48/09_confirm_load';
import type { FreightUpdatePage } from '../pages/otc/48/10_freight_update';
import type { FreightReportInputs } from '../pages/otc/48/11_allocate_freight_to_revenue_business_unit';
import type { AllocateFreightToRevenueBusinessUnitPage } from '../pages/otc/48/11_allocate_freight_to_revenue_business_unit';
import type { UpdatePreferenceOnBillableFreightPage } from '../pages/otc/48/12_update_preference_on_billable_freight';
import type { InvoiceEditPage } from '../pages/otc/48/13_invoice_edit';
import type { PrintInvoiceDomesticPage } from '../pages/otc/48/14_print_invoice_domestic';
import type { SalesUpdatePage } from '../pages/otc/48/15_sales_update';
import type { ThirdSession } from '../common/session';
import type { LotPreparationResult } from '../utils/lot_preparation';

const { Given, When, Then } = createBdd();
// Each scenario owns its data and page object through its isolated Playwright page.
export interface WorkflowState {
  /** Populated by a multi-case BDD scenario; root live tests use workflows/otc/48/batch.ts. */
  report_cases?: WorkflowState[];
  acknowledgment_batch_result?: Awaited<ReturnType<PrintAckPage['print_acknowledgments']>>;
  freight_update_batch_results?: Awaited<ReturnType<FreightUpdatePage['run_many']>>;
  allocation_batch_results?: Awaited<ReturnType<AllocateFreightToRevenueBusinessUnitPage['run_many']>>;
  print_invoice_batch_result?: Awaited<ReturnType<PrintInvoiceDomesticPage['run_many']>>;
  invoice_edit_batch_result?: Awaited<ReturnType<InvoiceEditPage['run_many']>>;
  sales_update_batch_result?: Awaited<ReturnType<SalesUpdatePage['run_many']>>;
  data?: SalesOrderTestData;
  entry?: SalesOrderEntryPage;
  result?: SalesOrderResult;
  holds?: HoldProcess;
  prepared_lots?: readonly LotPreparationResult[];
  third_session?: ThirdSession;
  ack?: PrintAckPage;
  ack_order_number?: string;
  load_build_order_number?: string;
  load_build_input?: LoadBuildInput;
  load_build_result?: LoadBuildResult;
  approval_load_number?: string;
  approval_page?: ApproveLoadPage;
  approval_result?: ApproveLoadResult;
  trailer_seal_input?: TrailerSealInput;
  trailer_seal_load_number?: string;
  trailer_seal_result?: TrailerSealResult;
  pick_confirm_order_number?: string;
  pick_confirm_result?: PickConfirmResult;
  confirm_load_number?: string;
  confirm_load_result?: ConfirmLoadResult;
  freight_update_result?: Awaited<ReturnType<FreightUpdatePage['run']>>;
  freight_report_inputs?: FreightReportInputs;
  allocation_result?: Awaited<ReturnType<AllocateFreightToRevenueBusinessUnitPage['run']>>;
  billable_freight_preference_result?: Awaited<ReturnType<UpdatePreferenceOnBillableFreightPage['run']>>;
  invoice_edit_result?: Awaited<ReturnType<InvoiceEditPage['run']>>;
  print_invoice_domestic_result?: Awaited<ReturnType<PrintInvoiceDomesticPage['run']>>;
  sales_update_result?: Awaited<ReturnType<SalesUpdatePage['run']>>;
  hold_input?: { order_number: string; hold_code: string; branch_plant: string };
}
const orders = new WeakMap<Page, WorkflowState>();

export function otc48_state(page: Page): WorkflowState {
  let state = orders.get(page);
  if (!state) {
    state = {};
    orders.set(page, state);
  }
  return state;
}

export function selected_report_cases(page: Page): WorkflowState[] {
  const state = otc48_state(page);
  const cases = state.report_cases ?? [state];
  if (!cases.length) throw new Error('At least one selected workflow case is required for reporting.');
  return cases;
}

Given('multiple selected workflow cases have acknowledged order and load numbers', async ({ page }) => {
  const cases = selected_report_cases(page);
  if (cases.length < 2 || cases.some(entry => !entry.data || !entry.result || !entry.load_build_result)) {
    throw new Error('Retain the selected cases and their acknowledged order/load results before batch reporting.');
  }
});

Given('multiple selected workflow cases have acknowledged order numbers', async ({ page }) => {
  const cases = selected_report_cases(page);
  if (cases.length < 2 || cases.some(entry => !entry.data || !entry.result?.order_number)) {
    throw new Error('Retain every selected case and its acknowledged order before batch reporting.');
  }
});

function order(page: Page) {
  const state = orders.get(page);
  if (!state?.data || !state.entry) throw new Error('Load and validate Excel sales order data before entering the order.');
  return { data: state.data, entry: state.entry };
}

Given('I load and validate the configured Excel sales order data', async ({ page }) => {
  const state = otc48_state(page);
  const data = read_sales_order_test_data();
  state.data = data;
  state.entry = new SalesOrderEntryPage(page, async code => {
    state.holds?.queue_password_lookup(code, data.header.branch_plant);
  }, async requirement => { await state.holds?.wait_for_lot(requirement); }, async () => { await state.holds?.wait_for_preparation(); });
});

When('I open Sales Order Entry using the configured application and version', async ({ page }) => {
  const { application, version } = otc48_config.sales_order_entry;
  await order(page).entry.open(application, version);
});

When('I enter the sales header from Excel', async ({ page }) => {
  const { data, entry } = order(page);
  await entry.enter_header(data.header);
});

When('I save the header and continue past any template selection', async ({ page }) => {
  await order(page).entry.save_header();
});

When('I calculate the promised delivery date as the JDE order date plus 14 calendar days', async ({ page }) => {
  await order(page).entry.calculate_delivery_date();
});

When('I enter the Excel detail lines in LineNo order as their lots become ready', async ({ page }) => {
  const { data, entry } = order(page);
  await entry.enter_details(data);
});

When('I submit the sales order and capture reported hold codes', async ({ page }) => {
  await order(page).entry.submit_order();
});

Then('JDE displays a new non-empty Previous Order Number', async ({ page }) => {
  await order(page).entry.verify_order_created();
});

Then('the created order details and captured hold codes are recorded', async ({ page }) => {
  const { data, entry } = order(page);
  otc48_state(page).result = await entry.record_created_order(data.test_no);
});

Then('I cancel the next blank order and close Sales Order Entry', async ({ page }) => {
  await order(page).entry.close();
});
