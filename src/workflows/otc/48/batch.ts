// File role: Coordinates OTC48 workflow behavior in batch.ts.

import type { Page } from '@playwright/test';
import type { read_workflow_test_cases } from '../../../utils/excel_reader';
import { HoldProcess } from '../../../pages/otc/48/03_hold_process';
import { SalesOrderEntryPage, type SalesOrderResult } from '../../../pages/otc/48/02_sales_order_entry';
import { PrintAckPage } from '../../../pages/otc/48/04_print_ack';
import { LoadBuildPage } from '../../../pages/otc/48/05_load_build';
import { ApproveLoadPage } from '../../../pages/otc/48/06_approve_load';
import { TrailerSealPage } from '../../../pages/otc/48/07_trailer_seal';
import { PickConfirmPage } from '../../../pages/otc/48/08_pick_confirm';
import { ConfirmLoadPage } from '../../../pages/otc/48/09_confirm_load';
import { FreightUpdatePage } from '../../../pages/otc/48/10_freight_update';
import { FreightReportInputsPage, type FreightReportInputs } from '../../../pages/otc/48/11_allocate_freight_to_revenue_business_unit';
import { SalesUpdatePage } from '../../../pages/otc/48/15_sales_update';
import { run_freight_report_batch, run_invoice_report_batch } from './freight_reports';
import { stop_after_reached, requested_stop_point } from './run_control';

type Step = <T>(name: string, action: () => Promise<T>) => Promise<T>;


/** Sequential cases within each process, with a barrier before the next process. */
export async function run_case_stage<T>(cases: readonly T[], action: (entry: T, index: number) => Promise<void>) {
  for (let index = 0; index < cases.length; index++) await action(cases[index], index);
}

export async function run_workflow_batch(page: Page, inputs: ReturnType<typeof read_workflow_test_cases>,
  step: Step, attach: (name: string, value: unknown) => Promise<void>) {
  if (!inputs.length) throw new Error('At least one workflow test case is required.');
  const cases = inputs.map(input => ({ ...input, order: undefined as SalesOrderResult | undefined,
    load: undefined as Awaited<ReturnType<LoadBuildPage['build']>> | undefined }));
  const holds = new HoldProcess(page);
  let failed = false;
  let release_queue: Promise<{ error?: unknown }> = Promise.resolve({});
  const deferred_releases: typeof cases = [];
  const stage = async (name: string, action: (entry: typeof cases[number]) => Promise<unknown>) =>
    step(name, () => run_case_stage(cases, async entry => {
      await step(`TestNo ${entry.data.test_no}`, async () => {
        const result = await action(entry);
        if (result !== undefined) await attach(`${entry.data.test_no}-${name}`, result);
      });
    }));
  try {
    stop_after_reached(1);
    await step('01 - Prepare shared isolated sessions and aggregate lot demand', () => holds.start(cases.map(c => c.data), true));
    let sales_data = cases[0].data;
    const sales = new SalesOrderEntryPage(page,
      async code => holds.queue_password_lookup(code, sales_data.header.branch_plant),
      requirement => holds.wait_for_lot(requirement), () => holds.wait_for_preparation());
    stop_after_reached(2);
    await stage('02 - Sales Order Entry', async entry => {
      sales_data = entry.data;
      entry.order = await sales.enter_sales_order(entry.data, entry === cases[cases.length - 1]);
      console.log('[Desktop result] ' + JSON.stringify({ test_no: entry.data.test_no, order_number: entry.order.order_number, load_number: '' }));
      if (cases.length > 1) {
        // A stop chosen during sessions must not start process 03 in the background.
        if (requested_stop_point() === 2) { deferred_releases.push(entry); return entry.order; }
        const order = entry.order;
        const branch = entry.data.header.branch_plant;
        release_queue = release_queue.then(async previous => {
          if (previous.error !== undefined) return previous;
          try {
            await holds.release_in_third_session(order, branch);
            holds.verify_released(order);
            return {};
          } catch (error) {
            console.error(`[Hold Release] Background release failed for order ${order.order_number}.`, error);
            return { error };
          }
        });
      }
      return entry.order;
    });
    stop_after_reached(3);
    if (cases.length > 1) {
      await step('03 - Wait for background order hold releases', async () => {
        const result = await release_queue;
        if (result.error !== undefined) throw result.error;
        // The operator may move the stop point forward while sales is still running.
        for (const entry of deferred_releases) await holds.release_in_third_session(entry.order!, entry.data.header.branch_plant);
        for (const entry of cases) holds.verify_released(entry.order!);
        await holds.close_release_session();
      });
    } else {
      await stage('03 - Release captured order holds', async entry => {
        await holds.release(entry.order!, entry.data.header.branch_plant);
        holds.verify_released(entry.order!);
      });
    }
    stop_after_reached(4);
    if (cases.length > 1) {
      await step('04 - Print acknowledgments using List of Values', async () => attach('04-print-acknowledgments',
        await new PrintAckPage(page).print_acknowledgments(cases.map(entry => entry.order!.order_number))));
    } else {
      await stage('04 - Print sales order acknowledgment', entry => new PrintAckPage(page).print_acknowledgment(entry.order!.order_number));
    }
    stop_after_reached(5);
    await stage('05 - Build load', async entry => {
      entry.load = await new LoadBuildPage(page).build(entry.order!.order_number, entry.data.load_build);
      console.log('[Desktop result] ' + JSON.stringify({ test_no: entry.data.test_no, order_number: entry.order!.order_number, load_number: entry.load.load_number }));
      return entry.load;
    });
    stop_after_reached(6);
    await stage('06 - Approve load', entry => new ApproveLoadPage(page).approve(entry.load!.load_number));
    stop_after_reached(7);
    await stage('07 - Trailer and seal', entry => new TrailerSealPage(page).add(entry.load!.load_number, entry.trailer_seal));
    const pick_confirm = new PickConfirmPage(page);
    stop_after_reached(8);
    await stage('08 - Pick Confirm', entry => pick_confirm.confirm(entry.order!.order_number,
      undefined, entry === cases[cases.length - 1]));
    const confirm_load = new ConfirmLoadPage(page);
    stop_after_reached(9);
    await stage('09 - Confirm Load', entry => confirm_load.confirm(entry.load!.load_number,
      entry === cases[cases.length - 1]));
    stop_after_reached(10);
    if (cases.length > 1) {
      await step('10 - Freight Update using load lists grouped by Ship To', async () => attach('10FreightUpdate',
        await new FreightUpdatePage(page).run_many(cases.map(entry => ({
          ship_to: entry.data.header.ship_to, load_number: entry.load!.load_number,
        })), false)));
    } else {
      await stage('10 - Freight Update', entry => new FreightUpdatePage(page).run({
        ship_to: entry.data.header.ship_to, load_number: entry.load!.load_number,
      }, false));
    }
    stop_after_reached(11);
    const secondary = await holds.secondary_page_for_reports();
    const freight_inputs: FreightReportInputs[] = [];
    const lookup = new FreightReportInputsPage(secondary);
    try {
      await stage('Read F4981 report inputs', async entry => {
        freight_inputs.push(await lookup.read(entry.order!.order_number, false));
      });
    } finally {
      await lookup.close();
    }
    stop_after_reached(11);
    await attach('11-12-freight-reports', await run_freight_report_batch(page, secondary, freight_inputs, step));
    stop_after_reached(13);
    await attach('13-14-invoice-reports', await run_invoice_report_batch(page, secondary, cases.map(c => c.order!.order_number), step));
    stop_after_reached(15);
    if (cases.length > 1) {
      await step('15 - Sales Update using List of Values', async () => attach('15SalesUpdate',
        await new SalesUpdatePage(page).run_many(cases.map(entry => entry.order!.order_number))));
    } else await step('15 - Sales Update', () => run_case_stage(cases, async (entry, index) => {
      await step(`TestNo ${entry.data.test_no}`, async () => attach(`${entry.data.test_no}-sales-update`,
        await new SalesUpdatePage(page).run(entry.order!.order_number, index === cases.length - 1)));
    }));
    stop_after_reached(16);
    await attach('lotPreparation', holds.get_lot_preparation_results());
    await holds.wait_for_passwords();
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    // Never close a session while an already-started hold submission is pending.
    const release_result = await release_queue;
    if (failed && release_result.error !== undefined) console.error('[Workflow Batch] Background hold release also failed.', release_result.error);
    const summary = cases.map(entry => ({
      test_no: entry.data.test_no,
      order_number: entry.order?.order_number ?? '',
      load_number: entry.load?.load_number ?? '',
    }));
    console.info('[Workflow] Created order/load mapping. Blank numbers were not captured; this table does not verify final order or load status.');
    console.table(summary);
    // Preserve mappings even on failure, and always attempt session cleanup if attachment creation fails.
    const results = await Promise.allSettled([
      attach('workflow-order-load-summary', summary),
      holds.close(),
    ]);
    const failures = results.filter(result => result.status === 'rejected');
    if (failures.length) {
      if (!failed) throw new AggregateError(failures.map(result => result.reason), 'Workflow summary or session cleanup failed.');
      for (const failure of failures) console.error('[Workflow Batch] Summary or cleanup also failed after the workflow error.', failure.reason);
    }
  }
}
