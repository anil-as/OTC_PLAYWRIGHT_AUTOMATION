import type { Page } from '@playwright/test';
import type { readWorkflowTestCases } from '../../../utils/excelReader';
import { HoldProcess } from '../../../pages/OTC/48/03_HOLD_PROCESS';
import { SalesOrderEntryPage, type SalesOrderResult } from '../../../pages/OTC/48/02_SALES_ORDER_ENTRY';
import { PrintAckPage } from '../../../pages/OTC/48/04_PRINT_ACK';
import { LoadBuildPage } from '../../../pages/OTC/48/05_LOAD_BUILD';
import { ApproveLoadPage } from '../../../pages/OTC/48/06_APPROVE_LOAD';
import { TrailerSealPage } from '../../../pages/OTC/48/07_TRAILER_SEAL';
import { PickConfirmPage } from '../../../pages/OTC/48/08_PICK_CONFIRM';
import { ConfirmLoadPage } from '../../../pages/OTC/48/09_CONFIRM_LOAD';
import { FreightUpdatePage } from '../../../pages/OTC/48/10_FREIGHT_UPDATE';
import { FreightReportInputsPage, type FreightReportInputs } from '../../../pages/OTC/48/11_ALLOCATE_FREIGHT_TO_REVENUE_BUSINESS_UNIT';
import { SalesUpdatePage } from '../../../pages/OTC/48/15_SALES_UPDATE';
import { runFreightReportBatch, runInvoiceReportBatch } from './freightReports';

type Step = <T>(name: string, action: () => Promise<T>) => Promise<T>;

/** Sequential cases within each process, with a barrier before the next process. */
export async function runCaseStage<T>(cases: readonly T[], action: (entry: T, index: number) => Promise<void>) {
  for (let index = 0; index < cases.length; index++) await action(cases[index], index);
}

export async function runWorkflowBatch(page: Page, inputs: ReturnType<typeof readWorkflowTestCases>,
  step: Step, attach: (name: string, value: unknown) => Promise<void>) {
  if (!inputs.length) throw new Error('At least one workflow test case is required.');
  const cases = inputs.map(input => ({ ...input, order: undefined as SalesOrderResult | undefined,
    load: undefined as Awaited<ReturnType<LoadBuildPage['build']>> | undefined }));
  const holds = new HoldProcess(page);
  let failed = false;
  let releaseQueue: Promise<{ error?: unknown }> = Promise.resolve({});
  const stage = async (name: string, action: (entry: typeof cases[number]) => Promise<unknown>) =>
    step(name, () => runCaseStage(cases, async entry => {
      await step(`TestNo ${entry.data.testNo}`, async () => {
        const result = await action(entry);
        if (result !== undefined) await attach(`${entry.data.testNo}-${name}`, result);
      });
    }));
  try {
    await step('01 - Prepare shared isolated sessions and aggregate lot demand', () => holds.start(cases.map(c => c.data), true));
    let salesData = cases[0].data;
    const sales = new SalesOrderEntryPage(page,
      async code => holds.queuePasswordLookup(code, salesData.header.branchPlant),
      requirement => holds.waitForLot(requirement), () => holds.waitForPreparation());
    await stage('02 - Sales Order Entry', async entry => {
      salesData = entry.data;
      entry.order = await sales.enterSalesOrder(entry.data, entry === cases[cases.length - 1]);
      if (cases.length > 1) {
        const order = entry.order;
        const branch = entry.data.header.branchPlant;
        releaseQueue = releaseQueue.then(async previous => {
          if (previous.error !== undefined) return previous;
          try {
            await holds.releaseInThirdSession(order, branch);
            holds.verifyReleased(order);
            return {};
          } catch (error) {
            console.error(`[Hold Release] Background release failed for order ${order.orderNumber}.`, error);
            return { error };
          }
        });
      }
      return entry.order;
    });
    if (cases.length > 1) {
      await step('03 - Wait for background order hold releases', async () => {
        const result = await releaseQueue;
        if (result.error !== undefined) throw result.error;
        for (const entry of cases) holds.verifyReleased(entry.order!);
        await holds.closeReleaseSession();
      });
    } else {
      await stage('03 - Release captured order holds', async entry => {
        await holds.release(entry.order!, entry.data.header.branchPlant);
        holds.verifyReleased(entry.order!);
      });
    }
    if (cases.length > 1) {
      await step('04 - Print acknowledgments using List of Values', async () => attach('04-print-acknowledgments',
        await new PrintAckPage(page).printAcknowledgments(cases.map(entry => entry.order!.orderNumber))));
    } else {
      await stage('04 - Print sales order acknowledgment', entry => new PrintAckPage(page).printAcknowledgment(entry.order!.orderNumber));
    }
    await stage('05 - Build load', async entry => {
      entry.load = await new LoadBuildPage(page).build(entry.order!.orderNumber, entry.data.loadBuild);
      return entry.load;
    });
    await stage('06 - Approve load', entry => new ApproveLoadPage(page).approve(entry.load!.loadNumber));
    await stage('07 - Trailer and seal', entry => new TrailerSealPage(page).add(entry.load!.loadNumber, entry.trailerSeal));
    const pickConfirm = new PickConfirmPage(page);
    await stage('08 - Pick Confirm', entry => pickConfirm.confirm(entry.order!.orderNumber,
      undefined, entry === cases[cases.length - 1]));
    const confirmLoad = new ConfirmLoadPage(page);
    await stage('09 - Confirm Load', entry => confirmLoad.confirm(entry.load!.loadNumber,
      entry === cases[cases.length - 1]));
    if (cases.length > 1) {
      await step('10 - Freight Update using load lists grouped by Ship To', async () => attach('10-freight-update',
        await new FreightUpdatePage(page).runMany(cases.map(entry => ({
          shipTo: entry.data.header.shipTo, loadNumber: entry.load!.loadNumber,
        })), false)));
    } else {
      await stage('10 - Freight Update', entry => new FreightUpdatePage(page).run({
        shipTo: entry.data.header.shipTo, loadNumber: entry.load!.loadNumber,
      }, false));
    }
    const secondary = await holds.secondaryPageForReports();
    const freightInputs: FreightReportInputs[] = [];
    const lookup = new FreightReportInputsPage(secondary);
    try {
      await stage('Read F4981 report inputs', async entry => {
        freightInputs.push(await lookup.read(entry.order!.orderNumber, false));
      });
    } finally {
      await lookup.close();
    }
    await attach('11-12-freight-reports', await runFreightReportBatch(page, secondary, freightInputs, step));
    await attach('13-14-invoice-reports', await runInvoiceReportBatch(page, secondary, cases.map(c => c.order!.orderNumber), step));
    if (cases.length > 1) {
      await step('15 - Sales Update using List of Values', async () => attach('15-sales-update',
        await new SalesUpdatePage(page).runMany(cases.map(entry => entry.order!.orderNumber))));
    } else await step('15 - Sales Update', () => runCaseStage(cases, async (entry, index) => {
      await step(`TestNo ${entry.data.testNo}`, async () => attach(`${entry.data.testNo}-sales-update`,
        await new SalesUpdatePage(page).run(entry.order!.orderNumber, index === cases.length - 1)));
    }));
    await attach('lot-preparation', holds.getLotPreparationResults());
    await holds.waitForPasswords();
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    // Never close a session while an already-started hold submission is pending.
    const releaseResult = await releaseQueue;
    if (failed && releaseResult.error !== undefined) console.error('[Workflow Batch] Background hold release also failed.', releaseResult.error);
    const summary = cases.map(entry => ({
      testNo: entry.data.testNo,
      orderNumber: entry.order?.orderNumber ?? '',
      loadNumber: entry.load?.loadNumber ?? '',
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
