// File role: Coordinates OTC48 workflow behavior in freight_reports.ts.

import { stop_after_reached } from './run_control';
import type { Page } from '@playwright/test';
import { report_numbers } from '../../../common/form';
import { AllocateFreightToRevenueBusinessUnitPage, type FreightReportInputs } from '../../../pages/otc/48/11_allocate_freight_to_revenue_business_unit';
import { UpdatePreferenceOnBillableFreightPage } from '../../../pages/otc/48/12_update_preference_on_billable_freight';
import { InvoiceEditPage } from '../../../pages/otc/48/13_invoice_edit';
import { PrintInvoiceDomesticPage } from '../../../pages/otc/48/14_print_invoice_domestic';

export interface ReportChainOptions {
  /** The full workflow has more reports in these sessions; standalone runs close normally. */
  keep_batch_versions_open?: boolean;
}

type ReportStep = <T>(name: string, action: () => Promise<T>) => Promise<T>;

/** Complete allocation for every order before starting any preference submission. */
export async function run_freight_report_batch(main_page: Page, secondary_page: Page, inputs: readonly FreightReportInputs[],
  step: ReportStep = async (_name, action) => action()) {
  if (main_page.context() === secondary_page.context()) throw new Error('Freight reports require isolated main and secondary sessions.');
  report_numbers(inputs.map(input => input.order_number), 'Freight report batch');
  const allocation = inputs.length > 1
    ? await step('11 - Allocate freight using order lists grouped by F4981 flags/type', () =>
      new AllocateFreightToRevenueBusinessUnitPage(main_page).run_many(inputs, false))
    : [];
  const preference = [];
  if (inputs.length === 1) for (const input of inputs) allocation.push(await step(`11 - Allocate freight / order ${input.order_number}`, () =>
    new AllocateFreightToRevenueBusinessUnitPage(main_page).run(input, false)));
  stop_after_reached(12);
  for (const input of inputs) preference.push(await step(`12 - Update preference / order ${input.order_number}`, () =>
    new UpdatePreferenceOnBillableFreightPage(secondary_page).run(input.order_number, false)));
  return { allocation, preference };
}

/** Prepare printing concurrently; all edits must acknowledge and close before any print submission. */
export async function run_invoice_report_batch(main_page: Page, secondary_page: Page, orders: readonly string[],
  step: ReportStep = async (_name, action) => action()) {
  if (main_page.context() === secondary_page.context()) throw new Error('Invoice reports require isolated main and secondary sessions.');
  report_numbers(orders, 'Invoice report batch');
  const edit = (async () => {
    if (orders.length > 1) return [await step('13 - Invoice Edit using List of Values (secondary session)', () =>
      new InvoiceEditPage(secondary_page).run_many(orders))];
    const results = [];
    for (let index = 0; index < orders.length; index++) results.push(await step(`13 - Invoice Edit / order ${orders[index]}`, () =>
      new InvoiceEditPage(secondary_page).run(orders[index], index === orders.length - 1)));
    return results;
  })().then(value => ({ ok: true as const, value }), error => ({ ok: false as const, error }));
  const printing = (async () => {
    const before_submit = async () => {
      const outcome = await edit;
      if (!outcome.ok) throw outcome.error;
      stop_after_reached(14);
    };
    if (orders.length > 1) return [await step('14 - Print Invoice Domestic using List of Values', () =>
      new PrintInvoiceDomesticPage(main_page).run_many(orders, before_submit, false))];
    const results = [];
    for (const order of orders) results.push(await step(`14 - Print Invoice Domestic / order ${order}`, () =>
      new PrintInvoiceDomesticPage(main_page).run(order, before_submit, false)));
    return results;
  })();
  const [edited, printed] = await Promise.allSettled([edit, printing] as const);
  if (edited.status === 'rejected') throw edited.reason;
  if (!edited.value.ok) throw edited.value.error;
  if (printed.status === 'rejected') throw printed.reason;
  return { invoice_edit: edited.value.value, print_invoice_domestic: printed.value };
}

/** Submit allocation first, then preference in its isolated secondary session. */
export async function run_freight_reports(main_page: Page, secondary_page: Page, input: FreightReportInputs,
  step: ReportStep = async (_name, action) => action(), options: ReportChainOptions = {}) {
  if (main_page.context() === secondary_page.context()) throw new Error('Freight reports require isolated main and secondary sessions.');
  const allocation = await step('11 - Allocate freight to the revenue business unit (main session)', () =>
    new AllocateFreightToRevenueBusinessUnitPage(main_page).run(input, !options.keep_batch_versions_open));
  stop_after_reached(12);
  const preference = await step('12 - Update preference on billable freight (secondary session)', () =>
    new UpdatePreferenceOnBillableFreightPage(secondary_page).run(input.order_number, !options.keep_batch_versions_open));
  return { allocation, preference };
}

/** Overlap preparation; release printing only after Invoice Edit submission acknowledgement. */
export async function run_invoice_reports(main_page: Page, secondary_page: Page, order_number: string,
  step: ReportStep = async (_name, action) => action(), options: ReportChainOptions = {}) {
  if (main_page.context() === secondary_page.context()) throw new Error('Invoice reports require isolated main and secondary sessions.');
  // Handle rejection immediately, including when print preparation is still in progress.
  const edit = (async () => step('13 - Invoice Edit (secondary session)', () => new InvoiceEditPage(secondary_page).run(order_number)))()
    .then(value => ({ status: 'fulfilled' as const, value }), reason => ({ status: 'rejected' as const, reason }));
  const printing = (async () => step('14 - Print Invoice Domestic (main session)', () =>
    new PrintInvoiceDomesticPage(main_page).run(order_number, async () => {
      console.info('[Invoice Reports] Print output prepared; waiting for Invoice Edit submission acknowledgement.');
      const outcome = await edit;
      if (outcome.status === 'rejected') throw outcome.reason;
      stop_after_reached(14);
      console.info('[Invoice Reports] Invoice Edit acknowledged; submitting Print Invoice Domestic.');
    }, !options.keep_batch_versions_open)))();
  const [edit_result, print_result] = await Promise.allSettled([edit, printing] as const);
  if (edit_result.status === 'rejected') throw edit_result.reason;
  if (edit_result.value.status === 'rejected') throw edit_result.value.reason;
  if (print_result.status === 'rejected') throw print_result.reason;
  return { invoice_edit: edit_result.value.value, print_invoice_domestic: print_result.value };
}
