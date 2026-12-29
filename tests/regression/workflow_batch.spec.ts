// File role: Verifies simulated OTC workflow behavior in workflow_batch.spec.ts.

import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { stop_after_reached } from '../../src/workflows/otc/48/run_control';
import * as XLSX from 'xlsx';
import { read_workflow_test_cases } from '../../src/utils/excel_reader';
import { lot_requirements } from '../../src/utils/lot_preparation';
import { run_case_stage } from '../../src/workflows/otc/48/batch';
import { run_freight_report_batch, run_invoice_report_batch } from '../../src/workflows/otc/48/freight_reports';
import { AllocateFreightToRevenueBusinessUnitPage } from '../../src/pages/otc/48/11_allocate_freight_to_revenue_business_unit';
import { UpdatePreferenceOnBillableFreightPage } from '../../src/pages/otc/48/12_update_preference_on_billable_freight';
import { InvoiceEditPage } from '../../src/pages/otc/48/13_invoice_edit';
import { PrintInvoiceDomesticPage } from '../../src/pages/otc/48/14_print_invoice_domestic';

test('every stop boundary exits before the next process, including the final process', async ({}, info) => {
  const previous = process.env.OTC48_RUN_CONTROL;
  const file = info.outputPath('stop.control');
  process.env.OTC48_RUN_CONTROL = file;
  try {
    for (let after_step = 1; after_step <= 15; after_step++) {
      writeFileSync(file, JSON.stringify({ after_step }));
      expect(() => stop_after_reached(after_step)).not.toThrow();
      expect(() => stop_after_reached(after_step + 1)).toThrow(`OTC_STOPPED_AFTER_PROCESS:${after_step}`);
    }
    writeFileSync(file, '{');
    expect(() => stop_after_reached(5)).toThrow();
  } finally { if (previous === undefined) delete process.env.OTC48_RUN_CONTROL; else process.env.OTC48_RUN_CONTROL = previous; }
});

test('stop after allocation prevents preference and stop after edit prevents print submission', async ({}, info) => {
  const previous = process.env.OTC48_RUN_CONTROL;
  const file = info.outputPath('reports.control');
  process.env.OTC48_RUN_CONTROL = file;
  const originals = [AllocateFreightToRevenueBusinessUnitPage.prototype.run, UpdatePreferenceOnBillableFreightPage.prototype.run,
    InvoiceEditPage.prototype.run, PrintInvoiceDomesticPage.prototype.run] as const;
  let preference_called = false;
  let print_submitted = false;
  const main = { context: () => 'main' } as unknown as import('@playwright/test').Page;
  const secondary = { context: () => 'secondary' } as unknown as import('@playwright/test').Page;
  try {
    AllocateFreightToRevenueBusinessUnitPage.prototype.run = async () => { writeFileSync(file, JSON.stringify({ after_step: 11 })); return {} as any; };
    UpdatePreferenceOnBillableFreightPage.prototype.run = async () => { preference_called = true; return {} as any; };
    await expect(run_freight_report_batch(main, secondary, [{ order_number: '123', bp: '', of: '', original_order_type: '' } as any])).rejects.toThrow('OTC_STOPPED_AFTER_PROCESS:11');
    expect(preference_called).toBe(false);
    InvoiceEditPage.prototype.run = async () => { writeFileSync(file, JSON.stringify({ after_step: 13 })); return {} as any; };
    PrintInvoiceDomesticPage.prototype.run = async (_order, before_submit) => { await before_submit?.(); print_submitted = true; return {} as any; };
    await expect(run_invoice_report_batch(main, secondary, ['123'])).rejects.toThrow('OTC_STOPPED_AFTER_PROCESS:13');
    expect(print_submitted).toBe(false);
  } finally {
    [AllocateFreightToRevenueBusinessUnitPage.prototype.run, UpdatePreferenceOnBillableFreightPage.prototype.run,
      InvoiceEditPage.prototype.run, PrintInvoiceDomesticPage.prototype.run] = originals;
    if (previous === undefined) delete process.env.OTC48_RUN_CONTROL; else process.env.OTC48_RUN_CONTROL = previous;
  }
});

function workbook(file: string, missing_seal = false) {
  const book = XLSX.utils.book_new();
  const numbers = ['1', '2', '3', '4', '5'];
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(numbers.map(TestNo => ({
    TestNo, BranchPlant: TestNo === '5' ? '20' : '10', SoldTo: '001', ShipTo: '002', CustomerPO: `PO${TestNo}`,
    RequestedDate: '12/11/2026', VehicleType: 'TRUCK', ModeOfTrn: 'T', CarrierNumber: '00123',
  }))), 'Header');
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(numbers.map(TestNo => ({
    TestNo, LineNo: '1', QuantityOrdered: '2.5', UnitOfMeasure: 'EA', ItemNumber: 'ITEM', Location: 'LOC', LotNumber: 'LOT',
  }))), 'Detail');
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(numbers.map(TestNo => ({
    TestNo, VehicleID: `TR${TestNo}`, SealNumber: missing_seal && TestNo === '5' ? '' : `SEAL${TestNo}`,
  }))), 'Others');
  XLSX.writeFile(book, file);
}

test('reads all five cases, joins matching inputs and aggregates stock across cases by branch', async ({}, info) => {
  const file = info.outputPath('cases.xlsx');
  workbook(file);
  const cases = read_workflow_test_cases('all', file);
  expect(cases.map(c => c.data.test_no)).toEqual(['1', '2', '3', '4', '5']);
  expect(cases[4].trailer_seal).toEqual({ trailer_id: 'TR5', seal_number: 'SEAL5' });
  expect(lot_requirements(cases.map(c => c.data)).map(r => [r.branch_plant, r.quantity_required])).toEqual([['10', '10'], ['20', '2.5']]);
  expect(read_workflow_test_cases('5,1', file).map(c => c.data.test_no)).toEqual(['5', '1']);
  expect(() => read_workflow_test_cases('1,1', file)).toThrow('unique');
  expect(() => read_workflow_test_cases('6', file)).toThrow('exactly one Header');
});

test('validates later cases before returning any runnable workflow input', async ({}, info) => {
  const file = info.outputPath('cases.xlsx');
  workbook(file, true);
  expect(() => read_workflow_test_cases('all', file)).toThrow('Others / TestNo 5: SealNumber is required');
});

test('selects one TestNo and inclusive numeric ranges without requiring consecutive IDs', async ({}, info) => {
  const file = info.outputPath('cases.xlsx');
  workbook(file);
  expect(read_workflow_test_cases('3', file).map(c => c.data.test_no)).toEqual(['3']);
  expect(read_workflow_test_cases('2-4', file).map(c => c.data.test_no)).toEqual(['2', '3', '4']);
  expect(read_workflow_test_cases('3-3', file).map(c => c.data.test_no)).toEqual(['3']);
  expect(read_workflow_test_cases('4-100000000000000000000', file).map(c => c.data.test_no)).toEqual(['4', '5']);
  expect(read_workflow_test_cases('1,3-4', file).map(c => c.data.test_no)).toEqual(['1', '3', '4']);
  expect(() => read_workflow_test_cases('4-2', file)).toThrow('start must not exceed end');
  expect(() => read_workflow_test_cases('6-9', file)).toThrow('matched no Header rows');
  expect(() => read_workflow_test_cases('1-3,3', file)).toThrow('unique');
  expect(() => read_workflow_test_cases('1,', file)).toThrow('at least one');
});

test('filters RequestedDate across ISO text, US text and formatted Excel date cells', async ({}, info) => {
  const file = info.outputPath('dates.xlsx');
  workbook(file);
  const book = XLSX.readFile(file);
  const sheet = book.Sheets.Header;
  sheet.F2 = { t: 's', v: '12/11/2026' };
  sheet.F3 = { t: 's', v: '2026-12-11' };
  sheet.F4 = { t: 'n', v: 46367, z: 'm/d/yy' }; // 2026-12-11, independent of display format.
  sheet.F5 = { t: 's', v: '12/12/2026' };
  sheet.F6 = { t: 's', v: '12/13/2026' };
  XLSX.writeFile(book, file);
  const filter = { date: '2026-12-11' };
  expect(read_workflow_test_cases('all', file, filter).map(c => c.data.test_no)).toEqual(['1', '2', '3']);
  expect(read_workflow_test_cases('all', file, { date: '12/11/2026' }).map(c => c.data.test_no)).toEqual(['1', '2', '3']);
  expect(read_workflow_test_cases('2-5', file, filter).map(c => c.data.test_no)).toEqual(['2', '3']);
  expect(read_workflow_test_cases('3,1', file, filter).map(c => c.data.test_no)).toEqual(['3', '1']);
  expect(() => read_workflow_test_cases('5', file, filter)).toThrow('No workflow TestNos match RequestedDate=2026-12-11');
  expect(read_workflow_test_cases('all', file, { date: '' })).toHaveLength(5);
});

test('accepts the workbook 1904 date system and preserves formatted TestNo identifiers', async ({}, info) => {
  const file = info.outputPath('dates.xlsx');
  workbook(file);
  const book = XLSX.readFile(file);
  book.Workbook = { ...book.Workbook, WBProps: { ...book.Workbook?.WBProps, date1904: true } };
  book.Sheets.Header.F2 = { t: 'n', v: 46367 - 1462, z: 'm/d/yy' };
  for (const sheet_name of ['Header', 'Detail', 'Others']) {
    book.Sheets[sheet_name].A2 = { t: 'n', v: 1, z: '000' };
  }
  XLSX.writeFile(book, file);
  expect(read_workflow_test_cases('1-1', file, { date: '2026-12-11' }).map(c => c.data.test_no)).toEqual(['001']);
  expect(read_workflow_test_cases('001', file, { date: '2026-12-11' })[0].data.test_no).toBe('001');
});

test('rejects invalid filter dates, missing columns and malformed selected worksheet dates', async ({}, info) => {
  const file = info.outputPath('dates.xlsx');
  workbook(file);
  expect(() => read_workflow_test_cases('all', file, { date: '11/12/26' })).toThrow('invalid date');
  expect(() => read_workflow_test_cases('all', file, { date: '2026-02-30' })).toThrow('invalid date');
  expect(() => read_workflow_test_cases('all', file, { date: '2026-12-11', date_column: 'MissingDate' })).toThrow('missing column "MissingDate"');
  const book = XLSX.readFile(file);
  book.Sheets.Header.F2 = { t: 's', v: '02/30/2026' };
  XLSX.writeFile(book, file);
  expect(() => read_workflow_test_cases('all', file, { date: '2026-12-11' })).toThrow('TestNo 1 / RequestedDate: invalid date');
  expect(read_workflow_test_cases('2', file, { date: '2026-12-11' })).toHaveLength(1);
});

test('uses environment filters set after config import: all means every case on the requested date', async ({}, info) => {
  const file = info.outputPath('dates.xlsx');
  workbook(file);
  const book = XLSX.readFile(file);
  for (const row of [3, 4, 5, 6]) book.Sheets.Header[`F${row}`] = { t: 's', v: '12/10/2026' };
  XLSX.writeFile(book, file);
  const keys = ['OTC48_TEST_NOS', 'OTC48_TEST_DATE', 'OTC48_TEST_DATE_COLUMN'] as const;
  const before = keys.map(key => process.env[key]);
  try {
    process.env.OTC48_TEST_NOS = 'all';
    process.env.OTC48_TEST_DATE = '12/11/2026';
    process.env.OTC48_TEST_DATE_COLUMN = 'RequestedDate';
    expect(read_workflow_test_cases(undefined, file).map(entry => entry.data.test_no)).toEqual(['1']);
    process.env.OTC48_TEST_DATE = '12/10/2026';
    expect(read_workflow_test_cases(undefined, file).map(entry => entry.data.test_no)).toEqual(['2', '3', '4', '5']);
  } finally {
    keys.forEach((key, index) => {
      if (before[index] === undefined) delete process.env[key];
      else process.env[key] = before[index];
    });
  }
});

test('stage barrier completes each case before advancing and stops on a failed case', async () => {
  const events: string[] = [];
  for (const stage of ['sales', 'holds', 'ack']) {
    await run_case_stage([1, 2, 3, 4, 5], async number => { await Promise.resolve(); events.push(`${stage}${number}`); });
  }
  expect(events).toEqual(['sales1', 'sales2', 'sales3', 'sales4', 'sales5', 'holds1', 'holds2', 'holds3', 'holds4', 'holds5', 'ack1', 'ack2', 'ack3', 'ack4', 'ack5']);
  const visited: number[] = [];
  await expect(run_case_stage([1, 2, 3], async n => { visited.push(n); if (n === 2) throw new Error('uncertain outcome'); })).rejects.toThrow('uncertain outcome');
  expect(visited).toEqual([1, 2]);
});

for (const failure of [false, true]) {
  test(`freight batch gates all preference submissions on all allocations: failure=${failure}`, async ({ page, browser }) => {
    const context = await browser.newContext();
    const secondary = await context.newPage();
    const allocation = AllocateFreightToRevenueBusinessUnitPage.prototype.run;
    const preference = UpdatePreferenceOnBillableFreightPage.prototype.run;
    const events: string[] = [];
    try {
      AllocateFreightToRevenueBusinessUnitPage.prototype.run = async (input, close, orders) => {
        expect(close).toBe(false);
        expect(orders).toEqual(['1', '2']);
        events.push(`allocate${orders!.join(',')}`);
        if (failure) throw new Error('allocation uncertain');
        return { input, program: 'R554982A', version: 'ODC0002', submission_acknowledged: true };
      };
      UpdatePreferenceOnBillableFreightPage.prototype.run = async (order_number, close) => {
        expect(close).toBe(false);
        events.push(`preference${order_number}`);
        return { order_number: order_number, program: 'R554981A', version: 'SCH0001', submission_acknowledged: true };
      };
      const pending = run_freight_report_batch(page, secondary, ['1', '2'].map(order_number => ({ order_number: order_number, bp: '', of: '', original_order_type: '' })));
      if (failure) await expect(pending).rejects.toThrow('allocation uncertain');
      else await pending;
      expect(events).toEqual(failure ? ['allocate1,2'] : ['allocate1,2', 'preference1', 'preference2']);
    } finally {
      AllocateFreightToRevenueBusinessUnitPage.prototype.run = allocation;
      UpdatePreferenceOnBillableFreightPage.prototype.run = preference;
      await context.close();
    }
  });

  test(`invoice batch gates printing on every edit and closes secondary on last edit: failure=${failure}`, async ({ page, browser }) => {
    const context = await browser.newContext();
    const secondary = await context.newPage();
    const edit = InvoiceEditPage.prototype.run_many;
    const printing = PrintInvoiceDomesticPage.prototype.run_many;
    const events: string[] = [];
    try {
      InvoiceEditPage.prototype.run_many = async (order_numbers, close = true) => {
        expect(close).toBe(true);
        expect(order_numbers).toEqual(['1', '2']);
        events.push(`edit${order_numbers.join(',')}`);
        await Promise.resolve();
        if (failure) throw new Error('edit uncertain');
        events.push('edit-closed');
        return { order_numbers: [...order_numbers], program: 'R5542INV', version: 'ODCTST01', submission_acknowledged: true };
      };
      PrintInvoiceDomesticPage.prototype.run_many = async (order_numbers, before_submit, close) => {
        expect(close).toBe(false);
        await before_submit!();
        events.push(`print${order_numbers.join(',')}`);
        return { order_numbers: [...order_numbers], program: 'R55425653', version: 'ODC0001', submission_acknowledged: true };
      };
      const pending = run_invoice_report_batch(page, secondary, ['1', '2']);
      if (failure) await expect(pending).rejects.toThrow('edit uncertain');
      else await pending;
      expect(events).toEqual(failure ? ['edit1,2'] : ['edit1,2', 'edit-closed', 'print1,2']);
    } finally {
      InvoiceEditPage.prototype.run_many = edit;
      PrintInvoiceDomesticPage.prototype.run_many = printing;
      await context.close();
    }
  });
}
