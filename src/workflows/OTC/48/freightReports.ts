import type { Page } from '@playwright/test';
import { reportNumbers } from '../../../common/form';
import { AllocateFreightToRevenueBusinessUnitPage, type FreightReportInputs } from '../../../pages/OTC/48/11_ALLOCATE_FREIGHT_TO_REVENUE_BUSINESS_UNIT';
import { UpdatePreferenceOnBillableFreightPage } from '../../../pages/OTC/48/12_UPDATE_PREFERENCE_ON_BILLABLE_FREIGHT';
import { InvoiceEditPage } from '../../../pages/OTC/48/13_INVOICE_EDIT';
import { PrintInvoiceDomesticPage } from '../../../pages/OTC/48/14_PRINT_INVOICE_DOMESTIC';

export interface ReportChainOptions {
  /** The full workflow has more reports in these sessions; standalone runs close normally. */
  keepBatchVersionsOpen?: boolean;
}

type ReportStep = <T>(name: string, action: () => Promise<T>) => Promise<T>;

/** Complete allocation for every order before starting any preference submission. */
export async function runFreightReportBatch(mainPage: Page, secondaryPage: Page, inputs: readonly FreightReportInputs[],
  step: ReportStep = async (_name, action) => action()) {
  if (mainPage.context() === secondaryPage.context()) throw new Error('Freight reports require isolated main and secondary sessions.');
  reportNumbers(inputs.map(input => input.orderNumber), 'Freight report batch');
  const allocation = inputs.length > 1
    ? await step('11 - Allocate freight using order lists grouped by F4981 flags/type', () =>
      new AllocateFreightToRevenueBusinessUnitPage(mainPage).runMany(inputs, false))
    : [];
  const preference = [];
  if (inputs.length === 1) for (const input of inputs) allocation.push(await step(`11 - Allocate freight / order ${input.orderNumber}`, () =>
    new AllocateFreightToRevenueBusinessUnitPage(mainPage).run(input, false)));
  for (const input of inputs) preference.push(await step(`12 - Update preference / order ${input.orderNumber}`, () =>
    new UpdatePreferenceOnBillableFreightPage(secondaryPage).run(input.orderNumber, false)));
  return { allocation, preference };
}

/** Prepare printing concurrently; all edits must acknowledge and close before any print submission. */
export async function runInvoiceReportBatch(mainPage: Page, secondaryPage: Page, orders: readonly string[],
  step: ReportStep = async (_name, action) => action()) {
  if (mainPage.context() === secondaryPage.context()) throw new Error('Invoice reports require isolated main and secondary sessions.');
  reportNumbers(orders, 'Invoice report batch');
  const edit = (async () => {
    if (orders.length > 1) return [await step('13 - Invoice Edit using List of Values (secondary session)', () =>
      new InvoiceEditPage(secondaryPage).runMany(orders))];
    const results = [];
    for (let index = 0; index < orders.length; index++) results.push(await step(`13 - Invoice Edit / order ${orders[index]}`, () =>
      new InvoiceEditPage(secondaryPage).run(orders[index], index === orders.length - 1)));
    return results;
  })().then(value => ({ ok: true as const, value }), error => ({ ok: false as const, error }));
  const printing = (async () => {
    const beforeSubmit = async () => {
      const outcome = await edit;
      if (!outcome.ok) throw outcome.error;
    };
    if (orders.length > 1) return [await step('14 - Print Invoice Domestic using List of Values', () =>
      new PrintInvoiceDomesticPage(mainPage).runMany(orders, beforeSubmit, false))];
    const results = [];
    for (const order of orders) results.push(await step(`14 - Print Invoice Domestic / order ${order}`, () =>
      new PrintInvoiceDomesticPage(mainPage).run(order, beforeSubmit, false)));
    return results;
  })();
  const [edited, printed] = await Promise.allSettled([edit, printing] as const);
  if (edited.status === 'rejected') throw edited.reason;
  if (!edited.value.ok) throw edited.value.error;
  if (printed.status === 'rejected') throw printed.reason;
  return { invoiceEdit: edited.value.value, printInvoiceDomestic: printed.value };
}

/** Submit allocation first, then preference in its isolated secondary session. */
export async function runFreightReports(mainPage: Page, secondaryPage: Page, input: FreightReportInputs,
  step: ReportStep = async (_name, action) => action(), options: ReportChainOptions = {}) {
  if (mainPage.context() === secondaryPage.context()) throw new Error('Freight reports require isolated main and secondary sessions.');
  const allocation = await step('11 - Allocate freight to the revenue business unit (main session)', () =>
    new AllocateFreightToRevenueBusinessUnitPage(mainPage).run(input, !options.keepBatchVersionsOpen));
  const preference = await step('12 - Update preference on billable freight (secondary session)', () =>
    new UpdatePreferenceOnBillableFreightPage(secondaryPage).run(input.orderNumber, !options.keepBatchVersionsOpen));
  return { allocation, preference };
}

/** Overlap preparation; release printing only after Invoice Edit submission acknowledgement. */
export async function runInvoiceReports(mainPage: Page, secondaryPage: Page, orderNumber: string,
  step: ReportStep = async (_name, action) => action(), options: ReportChainOptions = {}) {
  if (mainPage.context() === secondaryPage.context()) throw new Error('Invoice reports require isolated main and secondary sessions.');
  // Handle rejection immediately, including when print preparation is still in progress.
  const edit = (async () => step('13 - Invoice Edit (secondary session)', () => new InvoiceEditPage(secondaryPage).run(orderNumber)))()
    .then(value => ({ status: 'fulfilled' as const, value }), reason => ({ status: 'rejected' as const, reason }));
  const printing = (async () => step('14 - Print Invoice Domestic (main session)', () =>
    new PrintInvoiceDomesticPage(mainPage).run(orderNumber, async () => {
      console.info('[Invoice Reports] Print output prepared; waiting for Invoice Edit submission acknowledgement.');
      const outcome = await edit;
      if (outcome.status === 'rejected') throw outcome.reason;
      console.info('[Invoice Reports] Invoice Edit acknowledged; submitting Print Invoice Domestic.');
    }, !options.keepBatchVersionsOpen)))();
  const [editResult, printResult] = await Promise.allSettled([edit, printing] as const);
  if (editResult.status === 'rejected') throw editResult.reason;
  if (editResult.value.status === 'rejected') throw editResult.value.reason;
  if (printResult.status === 'rejected') throw printResult.reason;
  return { invoiceEdit: editResult.value.value, printInvoiceDomestic: printResult.value };
}
