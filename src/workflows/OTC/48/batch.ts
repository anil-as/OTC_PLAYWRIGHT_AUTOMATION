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
  const stage = async (name: string, action: (entry: typeof cases[number]) => Promise<unknown>) =>
    step(name, () => runCaseStage(cases, async entry => {
      await step(`TestNo ${entry.data.testNo}`, async () => {
        const result = await action(entry);
        if (result !== undefined) await attach(`${entry.data.testNo}-${name}`, result);
      });
    }));
  try {
    await step('01 - Prepare shared isolated sessions and aggregate lot demand', () => holds.start(cases.map(c => c.data), true));
    await stage('02 - Sales Order Entry', async entry => {
      entry.order = await new SalesOrderEntryPage(page,
        async code => holds.queuePasswordLookup(code, entry.data.header.branchPlant),
        requirement => holds.waitForLot(requirement), () => holds.waitForPreparation()).enterSalesOrder(entry.data);
      return entry.order;
    });
    await stage('03 - Release captured order holds', async entry => {
      await holds.release(entry.order!, entry.data.header.branchPlant);
      holds.verifyReleased(entry.order!);
    });
    await stage('04 - Print sales order acknowledgment', entry => new PrintAckPage(page).printAcknowledgment(entry.order!.orderNumber));
    await stage('05 - Build load', async entry => {
      entry.load = await new LoadBuildPage(page).build(entry.order!.orderNumber, entry.data.loadBuild);
      return entry.load;
    });
    await stage('06 - Approve load', entry => new ApproveLoadPage(page).approve(entry.load!.loadNumber));
    await stage('07 - Trailer and seal', entry => new TrailerSealPage(page).add(entry.load!.loadNumber, entry.trailerSeal));
    await stage('08 - Pick Confirm', entry => new PickConfirmPage(page).confirm(entry.order!.orderNumber));
    await stage('09 - Confirm Load', entry => new ConfirmLoadPage(page).confirm(entry.load!.loadNumber));
    await stage('10 - Freight Update', entry => new FreightUpdatePage(page).run({
      shipTo: entry.data.header.shipTo, loadNumber: entry.load!.loadNumber,
    }, false));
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
    await step('15 - Sales Update', () => runCaseStage(cases, async (entry, index) => {
      await step(`TestNo ${entry.data.testNo}`, async () => attach(`${entry.data.testNo}-sales-update`,
        await new SalesUpdatePage(page).run(entry.order!.orderNumber, index === cases.length - 1)));
    }));
    await attach('lot-preparation', holds.getLotPreparationResults());
    await holds.waitForPasswords();
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    try { await holds.close(); }
    catch (error) {
      if (!failed) throw error;
      console.error('[Workflow Batch] Session cleanup also failed after the workflow error.', error);
    }
  }
}
