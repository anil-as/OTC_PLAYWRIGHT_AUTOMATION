import type { Page } from '@playwright/test';
import type { read_workflow_test_cases } from '../../../utils/excel_reader';
import { HoldProcess, HoldPasswordPage, HoldReleasePage } from '../../../pages/otc/48/03_hold_process';
import { SalesOrderEntryPage } from '../../../pages/otc/48/02_sales_order_entry';
import { PrintAckPage } from '../../../pages/otc/48/04_print_ack';
import { LoadBuildPage } from '../../../pages/otc/48/05_load_build';
import { ApproveLoadPage } from '../../../pages/otc/48/06_approve_load';
import { TrailerSealPage } from '../../../pages/otc/48/07_trailer_seal';
import { PickConfirmPage } from '../../../pages/otc/48/08_pick_confirm';
import { ConfirmLoadPage } from '../../../pages/otc/48/09_confirm_load';
import { FreightUpdatePage } from '../../../pages/otc/48/10_freight_update';
import { FreightReportInputsPage, AllocateFreightToRevenueBusinessUnitPage } from '../../../pages/otc/48/11_allocate_freight_to_revenue_business_unit';
import { SalesUpdatePage } from '../../../pages/otc/48/15_sales_update';
import { run_invoice_reports } from './freight_reports';
import { InvoiceEditPage } from '../../../pages/otc/48/13_invoice_edit';
import { UpdatePreferenceOnBillableFreightPage } from '../../../pages/otc/48/12_update_preference_on_billable_freight';
import { JdeSession } from '../../../common/session';
import { process_names, validate_runtime_inputs, type RunSelection } from './run_selection';
import { existsSync, readFileSync } from 'node:fs';


type Step = <T>(name: string, action: () => Promise<T>) => Promise<T>;

function stop_after_reached(process_no: number) {
  const control_path = process.env.OTC48_RUN_CONTROL;
  if (!control_path || !existsSync(control_path)) return;
  try {
    const control = JSON.parse(readFileSync(control_path, 'utf8')) as { after_step?: number };
    const after_step = control.after_step;
    if (typeof after_step === 'number' && Number.isInteger(after_step) && process_no > after_step) {
      throw new Error(`Workflow stopped after process ${after_step}.`);
    }
  } catch (error) { if (error instanceof Error && error.message.startsWith('Workflow stopped')) throw error; }
}

/** Execute only approved processes for all selected cases. Sessions are owned here and never replay submissions. */
export async function run_selected_processes(page: Page, inputs: ReturnType<typeof read_workflow_test_cases>, selection: RunSelection,
  step: Step, attach: (name: string, value: unknown) => Promise<void>) {
  validate_runtime_inputs(selection, inputs.map(input => input.data.test_no));
  const steps = selection.steps!;
  const cases = inputs.map(input => {
    const runtime = selection.runtime_inputs?.find(row => row.test_no === input.data.test_no);
    return { ...input, runtime, order_number: runtime?.order_number || '', load_number: runtime?.load_number || '',
      hold_codes: runtime?.hold_code ? [runtime.hold_code] : [] };
  });
  const holds = steps.includes(2) ? new HoldProcess(page) : undefined;
  let secondary_context: import('@playwright/test').BrowserContext | undefined;
  let secondary: Page | undefined;
  const secondary_page = async () => {
    if (secondary) return secondary;
    if (holds) return secondary = await holds.secondary_page_for_reports();
    secondary_context = await page.context().browser()!.newContext();
    secondary_context.setDefaultTimeout(30_000);
    secondary_context.setDefaultNavigationTimeout(60_000);
    secondary = await secondary_context.newPage();
    await new JdeSession(secondary).login('secondary');
    return secondary;
  };
  let failure: unknown;
  try {
    if (holds) await holds.start(cases.map(entry => entry.data), true);
    else await new JdeSession(page).login();
    for (const process_no of steps) {
      stop_after_reached(process_no);
      // The coordinated print operation performs Invoice Edit and waits for its acknowledgement.
      if (process_no === 13 && steps.includes(14)) continue;
      for (const entry of cases) await step(`${String(process_no).padStart(2, '0')} - ${process_names[process_no - 1]} / Test ${entry.data.test_no}`, async () => {
        let result: unknown;
        switch (process_no) {
          case 2: {
            const sales = new SalesOrderEntryPage(page,
              async code => holds!.queue_password_lookup(code, entry.data.header.branch_plant),
              requirement => holds!.wait_for_lot(requirement), () => holds!.wait_for_preparation());
            const order = await sales.enter_sales_order(entry.data);
            entry.order_number = order.order_number; entry.hold_codes = order.hold_codes;
            console.log('[Desktop result] ' + JSON.stringify({ test_no: entry.data.test_no, order_number: entry.order_number, load_number: entry.load_number }));
            await holds!.wait_for_preparation();
            result = order; break;
          }
          case 3:
            if (holds) {
              await holds.release(entry, entry.data.header.branch_plant); holds.verify_released(entry);
            } else {
              const passwords = new HoldPasswordPage(await secondary_page());
              try {
                for (const code of entry.hold_codes) {
                  const password = await passwords.find_password(code, entry.runtime!.branch_plant!);
                  await new HoldReleasePage(page).release(entry.order_number, code, password);
                }
              } finally { await passwords.close(); }
            }
            break;
          case 4: result = await new PrintAckPage(page).print_acknowledgment(entry.order_number); break;
          case 5: {
            const load = await new LoadBuildPage(page).build(entry.order_number, {
              vehicle_type: entry.runtime!.vehicle_type!, mode_of_transport: entry.runtime!.mode_of_transport!, carrier_number: entry.runtime!.carrier_number!,
            });
            entry.load_number = load.load_number; result = load;
            console.log('[Desktop result] ' + JSON.stringify({ test_no: entry.data.test_no, order_number: entry.order_number, load_number: entry.load_number }));
            break;
          }
          case 6: result = await new ApproveLoadPage(page).approve(entry.load_number); break;
          case 7: result = await new TrailerSealPage(page).add(entry.load_number, { trailer_id: entry.runtime!.trailer_id!, seal_number: entry.runtime!.seal_number! }); break;
          case 8: result = await new PickConfirmPage(page).confirm(entry.order_number); break;
          case 9: result = await new ConfirmLoadPage(page).confirm(entry.load_number); break;
          case 10: result = await new FreightUpdatePage(page).run({ ship_to: entry.runtime!.ship_to!, load_number: entry.load_number }); break;
          case 11: {
            const input = await new FreightReportInputsPage(await secondary_page()).read(entry.order_number);
            result = await new AllocateFreightToRevenueBusinessUnitPage(page).run(input); break;
          }
          case 12: result = await new UpdatePreferenceOnBillableFreightPage(await secondary_page()).run(entry.order_number); break;
          case 13: result = await new InvoiceEditPage(await secondary_page()).run(entry.order_number); break;
          case 14: result = await run_invoice_reports(page, await secondary_page(), entry.order_number, step); break;
          case 15: result = await new SalesUpdatePage(page).run(entry.order_number); break;
        }
        if (result !== undefined) await attach(`${entry.data.test_no}-process-${process_no}`, result);
      });
    }
    if (holds) await holds.wait_for_passwords();
  } catch (error) { failure = error; throw error; }
  finally {
    const outcomes = await Promise.allSettled([
      attach('workflow-order-load-summary', cases.map(entry => ({ test_no: entry.data.test_no, order_number: entry.order_number, load_number: entry.load_number }))),
      holds?.close(), secondary_context?.close(),
    ]);
    const errors = outcomes.filter(outcome => outcome.status === 'rejected');
    if (errors.length && !failure) throw new AggregateError(errors.map(outcome => outcome.reason), 'Selected process cleanup failed.');
    for (const error of errors) console.error('[Selected processes] Cleanup also failed.', error.reason);
  }
}
