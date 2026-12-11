import { createBdd } from 'playwright-bdd';
import type { Page } from '@playwright/test';
import type { LoadBuildInput, SalesOrderTestData, TrailerSealInput } from '../config/OTC/48.config';
import { otc48Config } from '../config/OTC/48.config';
import { SalesOrderEntryPage, type SalesOrderResult } from '../pages/OTC/48/02_SALES_ORDER_ENTRY';
import { readSalesOrderTestData } from '../utils/excelReader';
import type { HoldProcess } from '../pages/OTC/48/03_HOLD_PROCESS';
import type { PrintAckPage } from '../pages/OTC/48/04_PRINT_ACK';
import type { LoadBuildResult } from '../pages/OTC/48/05_LOAD_BUILD';
import type { ApproveLoadPage, ApproveLoadResult } from '../pages/OTC/48/06_APPROVE_LOAD';
import type { TrailerSealResult } from '../pages/OTC/48/07_TRAILER_SEAL';
import type { PickConfirmResult } from '../pages/OTC/48/08_PICK_CONFIRM';
import type { ConfirmLoadResult } from '../pages/OTC/48/09_CONFIRM_LOAD';
import type { FreightUpdatePage } from '../pages/OTC/48/10_FREIGHT_UPDATE';
import type { FreightReportInputs } from '../pages/OTC/48/11_ALLOCATE_FREIGHT_TO_REVENUE_BUSINESS_UNIT';
import type { AllocateFreightToRevenueBusinessUnitPage } from '../pages/OTC/48/11_ALLOCATE_FREIGHT_TO_REVENUE_BUSINESS_UNIT';
import type { UpdatePreferenceOnBillableFreightPage } from '../pages/OTC/48/12_UPDATE_PREFERENCE_ON_BILLABLE_FREIGHT';
import type { InvoiceEditPage } from '../pages/OTC/48/13_INVOICE_EDIT';
import type { PrintInvoiceDomesticPage } from '../pages/OTC/48/14_PRINT_INVOICE_DOMESTIC';
import type { SalesUpdatePage } from '../pages/OTC/48/15_SALES_UPDATE';
import type { ThirdSession } from '../common/session';
import type { LotPreparationResult } from '../utils/LotPreparation';

const { Given, When, Then } = createBdd();
// Each scenario owns its data and page object through its isolated Playwright page.
export interface WorkflowState {
  /** Populated by a multi-case BDD scenario; root live tests use workflows/OTC/48/batch.ts. */
  reportCases?: WorkflowState[];
  acknowledgmentBatchResult?: Awaited<ReturnType<PrintAckPage['printAcknowledgments']>>;
  freightUpdateBatchResults?: Awaited<ReturnType<FreightUpdatePage['runMany']>>;
  allocationBatchResults?: Awaited<ReturnType<AllocateFreightToRevenueBusinessUnitPage['runMany']>>;
  printInvoiceBatchResult?: Awaited<ReturnType<PrintInvoiceDomesticPage['runMany']>>;
  invoiceEditBatchResult?: Awaited<ReturnType<InvoiceEditPage['runMany']>>;
  salesUpdateBatchResult?: Awaited<ReturnType<SalesUpdatePage['runMany']>>;
  data?: SalesOrderTestData;
  entry?: SalesOrderEntryPage;
  result?: SalesOrderResult;
  holds?: HoldProcess;
  preparedLots?: readonly LotPreparationResult[];
  thirdSession?: ThirdSession;
  ack?: PrintAckPage;
  ackOrderNumber?: string;
  loadBuildOrderNumber?: string;
  loadBuildInput?: LoadBuildInput;
  loadBuildResult?: LoadBuildResult;
  approvalLoadNumber?: string;
  approvalPage?: ApproveLoadPage;
  approvalResult?: ApproveLoadResult;
  trailerSealInput?: TrailerSealInput;
  trailerSealLoadNumber?: string;
  trailerSealResult?: TrailerSealResult;
  pickConfirmOrderNumber?: string;
  pickConfirmResult?: PickConfirmResult;
  confirmLoadNumber?: string;
  confirmLoadResult?: ConfirmLoadResult;
  freightUpdateResult?: Awaited<ReturnType<FreightUpdatePage['run']>>;
  freightReportInputs?: FreightReportInputs;
  allocationResult?: Awaited<ReturnType<AllocateFreightToRevenueBusinessUnitPage['run']>>;
  billableFreightPreferenceResult?: Awaited<ReturnType<UpdatePreferenceOnBillableFreightPage['run']>>;
  invoiceEditResult?: Awaited<ReturnType<InvoiceEditPage['run']>>;
  printInvoiceDomesticResult?: Awaited<ReturnType<PrintInvoiceDomesticPage['run']>>;
  salesUpdateResult?: Awaited<ReturnType<SalesUpdatePage['run']>>;
  holdInput?: { orderNumber: string; holdCode: string; branchPlant: string };
}
const orders = new WeakMap<Page, WorkflowState>();

export function otc48State(page: Page): WorkflowState {
  let state = orders.get(page);
  if (!state) {
    state = {};
    orders.set(page, state);
  }
  return state;
}

export function selectedReportCases(page: Page): WorkflowState[] {
  const state = otc48State(page);
  const cases = state.reportCases ?? [state];
  if (!cases.length) throw new Error('At least one selected workflow case is required for reporting.');
  return cases;
}

Given('multiple selected workflow cases have acknowledged order and load numbers', async ({ page }) => {
  const cases = selectedReportCases(page);
  if (cases.length < 2 || cases.some(entry => !entry.data || !entry.result || !entry.loadBuildResult)) {
    throw new Error('Retain the selected cases and their acknowledged order/load results before batch reporting.');
  }
});

function order(page: Page) {
  const state = orders.get(page);
  if (!state?.data || !state.entry) throw new Error('Load and validate Excel sales order data before entering the order.');
  return { data: state.data, entry: state.entry };
}

Given('I load and validate the configured Excel sales order data', async ({ page }) => {
  const state = otc48State(page);
  const data = readSalesOrderTestData();
  state.data = data;
  state.entry = new SalesOrderEntryPage(page, async code => {
    state.holds?.queuePasswordLookup(code, data.header.branchPlant);
  }, async requirement => { await state.holds?.waitForLot(requirement); }, async () => { await state.holds?.waitForPreparation(); });
});

When('I open Sales Order Entry using the configured application and version', async ({ page }) => {
  const { application, version } = otc48Config.salesOrderEntry;
  await order(page).entry.open(application, version);
});

When('I enter Sold To, Ship To, Customer PO, Branch Plant and Requested Date from the Excel header', async ({ page }) => {
  const { data, entry } = order(page);
  await entry.enterHeader(data.header);
});

When('I save the header, confirm permitted warnings and close the template selector if displayed', async ({ page }) => {
  await order(page).entry.saveHeader();
});

When('I calculate the promised delivery date as the JDE order date plus 14 calendar days', async ({ page }) => {
  await order(page).entry.calculateDeliveryDate();
});

When('I enter all Excel detail lines in LineNo order with quantity, unit of measure, item, optional unit price, location, lot number and promised delivery date', async ({ page }) => {
  const { data, entry } = order(page);
  await entry.enterDetails(data);
});

When('I submit the sales order, check Hold Code, start password lookup in the secondary session and confirm permitted warnings', async ({ page }) => {
  await order(page).entry.submitOrder();
});

Then('JDE displays a new non-empty Previous Order Number', async ({ page }) => {
  await order(page).entry.verifyOrderCreated();
});

Then('I record the created order number, order date, promised delivery date and captured hold codes', async ({ page }) => {
  const { data, entry } = order(page);
  otc48State(page).result = await entry.recordCreatedOrder(data.testNo);
});

Then('I cancel the next blank order and close Sales Order Entry', async ({ page }) => {
  await order(page).entry.close();
});
