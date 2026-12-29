// File role: Verifies simulated OTC workflow behavior in workflow_summary.spec.ts.

import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { run_workflow_batch } from '../../src/workflows/otc/48/batch';
import type { SalesOrderTestData } from '../../src/config/otc/48.config';
import { HoldProcess } from '../../src/pages/otc/48/03_hold_process';
import { SalesOrderEntryPage } from '../../src/pages/otc/48/02_sales_order_entry';
import { PrintAckPage } from '../../src/pages/otc/48/04_print_ack';
import { LoadBuildPage } from '../../src/pages/otc/48/05_load_build';
import { ApproveLoadPage } from '../../src/pages/otc/48/06_approve_load';

for (const after_step of [2, 5]) test(`operator stop after ${after_step} preserves results and never enters the next process`, async ({ page }, info) => {
  const previous = process.env.OTC48_RUN_CONTROL;
  const file = info.outputPath('operator.control');
  process.env.OTC48_RUN_CONTROL = file;
  const restore: (() => void)[] = [];
  function replace<T, K extends keyof T>(target: T, key: K, value: T[K]) {
    const original = target[key]; target[key] = value; restore.push(() => { target[key] = original; });
  }
  const inputs = ['1', '2'].map(test_no => ({ data: { test_no, header: { branch_plant: '1501' } } as SalesOrderTestData,
    trailer_seal: { trailer_id: 'TR', seal_number: 'S' } }));
  let releases = 0;
  let approvals = 0;
  let closed = false;
  let summary: unknown;
  try {
    replace(HoldProcess.prototype, 'start', async () => { writeFileSync(file, JSON.stringify({ after_step })); });
    replace(HoldProcess.prototype, 'release_in_third_session', async () => { releases++; });
    replace(HoldProcess.prototype, 'verify_released', () => {});
    replace(HoldProcess.prototype, 'close', async () => { closed = true; });
    replace(SalesOrderEntryPage.prototype, 'enter_sales_order', async data => ({ order_number: data.test_no, order_date: '', promised_delivery_date: '', hold_codes: [] }));
    replace(PrintAckPage.prototype, 'print_acknowledgments', async orders => ({ order_numbers: [...orders], program: 'R5542565A', version: 'ODC0001', submission_acknowledged: true }));
    replace(LoadBuildPage.prototype, 'build', async order_number => ({ order_number, load_number: '20' + order_number }));
    replace(ApproveLoadPage.prototype, 'approve', async () => { approvals++; throw Error('Must not approve'); });
    await expect(run_workflow_batch(page, inputs, async (_name, action) => action(), async (name, value) => {
      if (name === 'workflow-order-load-summary') summary = value;
    })).rejects.toThrow(`OTC_STOPPED_AFTER_PROCESS:${after_step}`);
    expect(approvals).toBe(0);
    expect(releases).toBe(after_step === 2 ? 0 : 2);
    expect(closed).toBe(true);
    expect(summary).toEqual(inputs.map(({ data }) => ({ test_no: data.test_no, order_number: data.test_no, load_number: after_step === 5 ? '20' + data.test_no : '' })));
  } finally {
    for (const action of restore.reverse()) action();
    if (previous === undefined) delete process.env.OTC48_RUN_CONTROL; else process.env.OTC48_RUN_CONTROL = previous;
  }
});

for (const stop_during_build of [true, false]) {
  test(`prints and attaches acknowledged order/load mappings on failure: partialLoads=${stop_during_build}`, async ({ page }) => {
    const restore: (() => void)[] = [];
    function replace<T, K extends keyof T>(target: T, key: K, value: T[K]) {
      const original = target[key];
      target[key] = value;
      restore.push(() => { target[key] = original; });
    }
    const inputs = ['1', '2', '3'].map(test_no => ({
      data: { test_no: test_no, header: { branch_plant: '1501' } } as SalesOrderTestData,
      trailer_seal: { trailer_id: 'TR', seal_number: 'SEAL' },
    }));
    const original_error = new Error('Business step stopped; do not replay.');
    const attachments = new Map<string, unknown>();
    const tables: unknown[] = [];
    let closed = false;
    const sales_instances = new Set<SalesOrderEntryPage>();
    const sales_close_flags: boolean[] = [];
    try {
      replace(console, 'table', value => { tables.push(value); });
      replace(HoldProcess.prototype, 'start', async data => { expect(data).toEqual(inputs.map(i => i.data)); });
      replace(HoldProcess.prototype, 'release', async () => {});
      replace(HoldProcess.prototype, 'release_in_third_session', async () => {});
      replace(HoldProcess.prototype, 'verify_released', () => {});
      replace(HoldProcess.prototype, 'close', async () => { closed = true; });
      replace(SalesOrderEntryPage.prototype, 'enter_sales_order', async function (this: SalesOrderEntryPage, data, close_after = true) {
        sales_instances.add(this);
        sales_close_flags.push(close_after);
        return { order_number: `100${data.test_no}`, order_date: '12/11/2026', promised_delivery_date: '12/25/2026', hold_codes: [] };
      });
      replace(PrintAckPage.prototype, 'print_acknowledgment', async order_number => ({ order_number: order_number, program: 'R5542565A', version: 'ODC0001' }));
      replace(PrintAckPage.prototype, 'print_acknowledgments', async order_numbers => ({ order_numbers: [...order_numbers], program: 'R5542565A', version: 'ODC0001', submission_acknowledged: true }));
      replace(LoadBuildPage.prototype, 'build', async order_number => {
        if (stop_during_build && order_number === '1002') throw original_error;
        return { order_number: order_number, load_number: `200${order_number.slice(-1)}` };
      });
      replace(ApproveLoadPage.prototype, 'approve', async () => { throw original_error; });
      await expect(run_workflow_batch(page, inputs, async (_name, action) => action(), async (name, value) => {
        attachments.set(name, value);
      })).rejects.toBe(original_error);
      const expected = inputs.map((entry, index) => ({
        test_no: entry.data.test_no, order_number: `100${entry.data.test_no}`,
        load_number: stop_during_build && index > 0 ? '' : `200${entry.data.test_no}`,
      }));
      expect(attachments.get('workflow-order-load-summary')).toEqual(expected);
      expect(tables.at(-1)).toEqual(expected);
      expect(closed).toBe(true);
      expect(sales_instances.size).toBe(1);
      expect(sales_close_flags).toEqual([false, false, true]);
    } finally {
      for (const action of restore.reverse()) action();
    }
  });
}

for (const release_fails of [false, true]) {
  test(`multi-order releases overlap sales and gate ACK: failure=${release_fails}`, async ({ page }) => {
    const original_start = HoldProcess.prototype.start;
    const original_release = HoldProcess.prototype.release_in_third_session;
    const original_verify = HoldProcess.prototype.verify_released;
    const original_close = HoldProcess.prototype.close;
    const original_sales = SalesOrderEntryPage.prototype.enter_sales_order;
    const original_ack = PrintAckPage.prototype.print_acknowledgments;
    const events: string[] = [];
    let unblock!: () => void;
    const gate = new Promise<void>(resolve => { unblock = resolve; });
    const stop = new Error('stop after ack');
    const release_error = new Error('release uncertain');
    const inputs = ['1', '2'].map(test_no => ({
      data: { test_no: test_no, header: { branch_plant: '1501' } } as SalesOrderTestData,
      trailer_seal: { trailer_id: 'TR', seal_number: 'S' },
    }));
    try {
      HoldProcess.prototype.start = async () => {};
      HoldProcess.prototype.verify_released = () => {};
      HoldProcess.prototype.close = async () => { events.push('close'); };
      HoldProcess.prototype.release_in_third_session = async order => {
        events.push(`release-start-${order.order_number}`);
        if (order.order_number === '1') await gate;
        if (release_fails) throw release_error;
        events.push(`release-end-${order.order_number}`);
      };
      SalesOrderEntryPage.prototype.enter_sales_order = async data => {
        events.push(`sales-${data.test_no}`);
        if (data.test_no === '2') {
          expect(events).toContain('release-start-1');
          expect(events).not.toContain('release-end-1');
          unblock();
        }
        return { order_number: data.test_no, order_date: '', promised_delivery_date: '', hold_codes: ['C1'] };
      };
      PrintAckPage.prototype.print_acknowledgments = async () => { events.push('ack'); throw stop; };
      await expect(run_workflow_batch(page, inputs, async (_name, action) => action(), async () => {}))
        .rejects.toBe(release_fails ? release_error : stop);
      if (release_fails) expect(events).not.toContain('ack');
      else expect(events.indexOf('ack')).toBeGreaterThan(events.indexOf('release-end-2'));
      expect(events.at(-1)).toBe('close');
    } finally {
      unblock();
      HoldProcess.prototype.start = original_start;
      HoldProcess.prototype.release_in_third_session = original_release;
      HoldProcess.prototype.verify_released = original_verify;
      HoldProcess.prototype.close = original_close;
      SalesOrderEntryPage.prototype.enter_sales_order = original_sales;
      PrintAckPage.prototype.print_acknowledgments = original_ack;
    }
  });
}
