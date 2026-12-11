import { test, expect } from '@playwright/test';
import { runWorkflowBatch } from '../../src/workflows/OTC/48/batch';
import type { SalesOrderTestData } from '../../src/config/OTC/48.config';
import { HoldProcess } from '../../src/pages/OTC/48/03_HOLD_PROCESS';
import { SalesOrderEntryPage } from '../../src/pages/OTC/48/02_SALES_ORDER_ENTRY';
import { PrintAckPage } from '../../src/pages/OTC/48/04_PRINT_ACK';
import { LoadBuildPage } from '../../src/pages/OTC/48/05_LOAD_BUILD';
import { ApproveLoadPage } from '../../src/pages/OTC/48/06_APPROVE_LOAD';

for (const stopDuringBuild of [true, false]) {
  test(`prints and attaches acknowledged order/load mappings on failure: partialLoads=${stopDuringBuild}`, async ({ page }) => {
    const restore: (() => void)[] = [];
    function replace<T, K extends keyof T>(target: T, key: K, value: T[K]) {
      const original = target[key];
      target[key] = value;
      restore.push(() => { target[key] = original; });
    }
    const inputs = ['1', '2', '3'].map(testNo => ({
      data: { testNo, header: { branchPlant: '1501' } } as SalesOrderTestData,
      trailerSeal: { trailerId: 'TR', sealNumber: 'SEAL' },
    }));
    const originalError = new Error('Business step stopped; do not replay.');
    const attachments = new Map<string, unknown>();
    const tables: unknown[] = [];
    let closed = false;
    const salesInstances = new Set<SalesOrderEntryPage>();
    const salesCloseFlags: boolean[] = [];
    try {
      replace(console, 'table', value => { tables.push(value); });
      replace(HoldProcess.prototype, 'start', async data => { expect(data).toEqual(inputs.map(i => i.data)); });
      replace(HoldProcess.prototype, 'release', async () => {});
      replace(HoldProcess.prototype, 'releaseInThirdSession', async () => {});
      replace(HoldProcess.prototype, 'verifyReleased', () => {});
      replace(HoldProcess.prototype, 'close', async () => { closed = true; });
      replace(SalesOrderEntryPage.prototype, 'enterSalesOrder', async function (this: SalesOrderEntryPage, data, closeAfter = true) {
        salesInstances.add(this);
        salesCloseFlags.push(closeAfter);
        return { orderNumber: `100${data.testNo}`, orderDate: '12/11/2026', promisedDeliveryDate: '12/25/2026', holdCodes: [] };
      });
      replace(PrintAckPage.prototype, 'printAcknowledgment', async orderNumber => ({ orderNumber, program: 'R5542565A', version: 'ODC0001' }));
      replace(PrintAckPage.prototype, 'printAcknowledgments', async orderNumbers => ({ orderNumbers: [...orderNumbers], program: 'R5542565A', version: 'ODC0001', submissionAcknowledged: true }));
      replace(LoadBuildPage.prototype, 'build', async orderNumber => {
        if (stopDuringBuild && orderNumber === '1002') throw originalError;
        return { orderNumber, loadNumber: `200${orderNumber.slice(-1)}` };
      });
      replace(ApproveLoadPage.prototype, 'approve', async () => { throw originalError; });
      await expect(runWorkflowBatch(page, inputs, async (_name, action) => action(), async (name, value) => {
        attachments.set(name, value);
      })).rejects.toBe(originalError);
      const expected = inputs.map((entry, index) => ({
        testNo: entry.data.testNo, orderNumber: `100${entry.data.testNo}`,
        loadNumber: stopDuringBuild && index > 0 ? '' : `200${entry.data.testNo}`,
      }));
      expect(attachments.get('workflow-order-load-summary')).toEqual(expected);
      expect(tables.at(-1)).toEqual(expected);
      expect(closed).toBe(true);
      expect(salesInstances.size).toBe(1);
      expect(salesCloseFlags).toEqual([false, false, true]);
    } finally {
      for (const action of restore.reverse()) action();
    }
  });
}

for (const releaseFails of [false, true]) {
  test(`multi-order releases overlap sales and gate ACK: failure=${releaseFails}`, async ({ page }) => {
    const originalStart = HoldProcess.prototype.start;
    const originalRelease = HoldProcess.prototype.releaseInThirdSession;
    const originalVerify = HoldProcess.prototype.verifyReleased;
    const originalClose = HoldProcess.prototype.close;
    const originalSales = SalesOrderEntryPage.prototype.enterSalesOrder;
    const originalAck = PrintAckPage.prototype.printAcknowledgments;
    const events: string[] = [];
    let unblock!: () => void;
    const gate = new Promise<void>(resolve => { unblock = resolve; });
    const stop = new Error('stop after ack');
    const releaseError = new Error('release uncertain');
    const inputs = ['1', '2'].map(testNo => ({
      data: { testNo, header: { branchPlant: '1501' } } as SalesOrderTestData,
      trailerSeal: { trailerId: 'TR', sealNumber: 'S' },
    }));
    try {
      HoldProcess.prototype.start = async () => {};
      HoldProcess.prototype.verifyReleased = () => {};
      HoldProcess.prototype.close = async () => { events.push('close'); };
      HoldProcess.prototype.releaseInThirdSession = async order => {
        events.push(`release-start-${order.orderNumber}`);
        if (order.orderNumber === '1') await gate;
        if (releaseFails) throw releaseError;
        events.push(`release-end-${order.orderNumber}`);
      };
      SalesOrderEntryPage.prototype.enterSalesOrder = async data => {
        events.push(`sales-${data.testNo}`);
        if (data.testNo === '2') {
          expect(events).toContain('release-start-1');
          expect(events).not.toContain('release-end-1');
          unblock();
        }
        return { orderNumber: data.testNo, orderDate: '', promisedDeliveryDate: '', holdCodes: ['C1'] };
      };
      PrintAckPage.prototype.printAcknowledgments = async () => { events.push('ack'); throw stop; };
      await expect(runWorkflowBatch(page, inputs, async (_name, action) => action(), async () => {}))
        .rejects.toBe(releaseFails ? releaseError : stop);
      if (releaseFails) expect(events).not.toContain('ack');
      else expect(events.indexOf('ack')).toBeGreaterThan(events.indexOf('release-end-2'));
      expect(events.at(-1)).toBe('close');
    } finally {
      unblock();
      HoldProcess.prototype.start = originalStart;
      HoldProcess.prototype.releaseInThirdSession = originalRelease;
      HoldProcess.prototype.verifyReleased = originalVerify;
      HoldProcess.prototype.close = originalClose;
      SalesOrderEntryPage.prototype.enterSalesOrder = originalSales;
      PrintAckPage.prototype.printAcknowledgments = originalAck;
    }
  });
}
