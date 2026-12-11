import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import { readWorkflowTestCases } from '../../src/utils/excelReader';
import { lotRequirements } from '../../src/utils/LotPreparation';
import { runCaseStage } from '../../src/workflows/OTC/48/batch';
import { runFreightReportBatch, runInvoiceReportBatch } from '../../src/workflows/OTC/48/freightReports';
import { AllocateFreightToRevenueBusinessUnitPage } from '../../src/pages/OTC/48/11_ALLOCATE_FREIGHT_TO_REVENUE_BUSINESS_UNIT';
import { UpdatePreferenceOnBillableFreightPage } from '../../src/pages/OTC/48/12_UPDATE_PREFERENCE_ON_BILLABLE_FREIGHT';
import { InvoiceEditPage } from '../../src/pages/OTC/48/13_INVOICE_EDIT';
import { PrintInvoiceDomesticPage } from '../../src/pages/OTC/48/14_PRINT_INVOICE_DOMESTIC';

function workbook(file: string, missingSeal = false) {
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
    TestNo, VehicleID: `TR${TestNo}`, SealNumber: missingSeal && TestNo === '5' ? '' : `SEAL${TestNo}`,
  }))), 'Others');
  XLSX.writeFile(book, file);
}

test('reads all five cases, joins matching inputs and aggregates stock across cases by branch', async ({}, info) => {
  const file = info.outputPath('cases.xlsx');
  workbook(file);
  const cases = readWorkflowTestCases('all', file);
  expect(cases.map(c => c.data.testNo)).toEqual(['1', '2', '3', '4', '5']);
  expect(cases[4].trailerSeal).toEqual({ trailerId: 'TR5', sealNumber: 'SEAL5' });
  expect(lotRequirements(cases.map(c => c.data)).map(r => [r.branchPlant, r.quantityRequired])).toEqual([['10', '10'], ['20', '2.5']]);
  expect(readWorkflowTestCases('5,1', file).map(c => c.data.testNo)).toEqual(['5', '1']);
  expect(() => readWorkflowTestCases('1,1', file)).toThrow('unique');
  expect(() => readWorkflowTestCases('6', file)).toThrow('exactly one Header');
});

test('validates later cases before returning any runnable workflow input', async ({}, info) => {
  const file = info.outputPath('cases.xlsx');
  workbook(file, true);
  expect(() => readWorkflowTestCases('all', file)).toThrow('Others / TestNo 5: SealNumber is required');
});

test('selects one TestNo and inclusive numeric ranges without requiring consecutive IDs', async ({}, info) => {
  const file = info.outputPath('cases.xlsx');
  workbook(file);
  expect(readWorkflowTestCases('3', file).map(c => c.data.testNo)).toEqual(['3']);
  expect(readWorkflowTestCases('2-4', file).map(c => c.data.testNo)).toEqual(['2', '3', '4']);
  expect(readWorkflowTestCases('3-3', file).map(c => c.data.testNo)).toEqual(['3']);
  expect(readWorkflowTestCases('4-100000000000000000000', file).map(c => c.data.testNo)).toEqual(['4', '5']);
  expect(readWorkflowTestCases('1,3-4', file).map(c => c.data.testNo)).toEqual(['1', '3', '4']);
  expect(() => readWorkflowTestCases('4-2', file)).toThrow('start must not exceed end');
  expect(() => readWorkflowTestCases('6-9', file)).toThrow('matched no Header rows');
  expect(() => readWorkflowTestCases('1-3,3', file)).toThrow('unique');
  expect(() => readWorkflowTestCases('1,', file)).toThrow('at least one');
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
  expect(readWorkflowTestCases('all', file, filter).map(c => c.data.testNo)).toEqual(['1', '2', '3']);
  expect(readWorkflowTestCases('all', file, { date: '12/11/2026' }).map(c => c.data.testNo)).toEqual(['1', '2', '3']);
  expect(readWorkflowTestCases('2-5', file, filter).map(c => c.data.testNo)).toEqual(['2', '3']);
  expect(readWorkflowTestCases('3,1', file, filter).map(c => c.data.testNo)).toEqual(['3', '1']);
  expect(() => readWorkflowTestCases('5', file, filter)).toThrow('No workflow TestNos match RequestedDate=2026-12-11');
  expect(readWorkflowTestCases('all', file, { date: '' })).toHaveLength(5);
});

test('accepts the workbook 1904 date system and preserves formatted TestNo identifiers', async ({}, info) => {
  const file = info.outputPath('dates.xlsx');
  workbook(file);
  const book = XLSX.readFile(file);
  book.Workbook = { ...book.Workbook, WBProps: { ...book.Workbook?.WBProps, date1904: true } };
  book.Sheets.Header.F2 = { t: 'n', v: 46367 - 1462, z: 'm/d/yy' };
  for (const sheetName of ['Header', 'Detail', 'Others']) {
    book.Sheets[sheetName].A2 = { t: 'n', v: 1, z: '000' };
  }
  XLSX.writeFile(book, file);
  expect(readWorkflowTestCases('1-1', file, { date: '2026-12-11' }).map(c => c.data.testNo)).toEqual(['001']);
  expect(readWorkflowTestCases('001', file, { date: '2026-12-11' })[0].data.testNo).toBe('001');
});

test('rejects invalid filter dates, missing columns and malformed selected worksheet dates', async ({}, info) => {
  const file = info.outputPath('dates.xlsx');
  workbook(file);
  expect(() => readWorkflowTestCases('all', file, { date: '11/12/26' })).toThrow('invalid date');
  expect(() => readWorkflowTestCases('all', file, { date: '2026-02-30' })).toThrow('invalid date');
  expect(() => readWorkflowTestCases('all', file, { date: '2026-12-11', dateColumn: 'MissingDate' })).toThrow('missing column "MissingDate"');
  const book = XLSX.readFile(file);
  book.Sheets.Header.F2 = { t: 's', v: '02/30/2026' };
  XLSX.writeFile(book, file);
  expect(() => readWorkflowTestCases('all', file, { date: '2026-12-11' })).toThrow('TestNo 1 / RequestedDate: invalid date');
  expect(readWorkflowTestCases('2', file, { date: '2026-12-11' })).toHaveLength(1);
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
    expect(readWorkflowTestCases(undefined, file).map(entry => entry.data.testNo)).toEqual(['1']);
    process.env.OTC48_TEST_DATE = '12/10/2026';
    expect(readWorkflowTestCases(undefined, file).map(entry => entry.data.testNo)).toEqual(['2', '3', '4', '5']);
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
    await runCaseStage([1, 2, 3, 4, 5], async number => { await Promise.resolve(); events.push(`${stage}${number}`); });
  }
  expect(events).toEqual(['sales1', 'sales2', 'sales3', 'sales4', 'sales5', 'holds1', 'holds2', 'holds3', 'holds4', 'holds5', 'ack1', 'ack2', 'ack3', 'ack4', 'ack5']);
  const visited: number[] = [];
  await expect(runCaseStage([1, 2, 3], async n => { visited.push(n); if (n === 2) throw new Error('uncertain outcome'); })).rejects.toThrow('uncertain outcome');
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
        return { input, program: 'R554982A', version: 'ODC0002', submissionAcknowledged: true };
      };
      UpdatePreferenceOnBillableFreightPage.prototype.run = async (orderNumber, close) => {
        expect(close).toBe(false);
        events.push(`preference${orderNumber}`);
        return { orderNumber, program: 'R554981A', version: 'SCH0001', submissionAcknowledged: true };
      };
      const pending = runFreightReportBatch(page, secondary, ['1', '2'].map(orderNumber => ({ orderNumber, bp: '', of: '', originalOrderType: '' })));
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
    const edit = InvoiceEditPage.prototype.runMany;
    const printing = PrintInvoiceDomesticPage.prototype.runMany;
    const events: string[] = [];
    try {
      InvoiceEditPage.prototype.runMany = async (orderNumbers, close = true) => {
        expect(close).toBe(true);
        expect(orderNumbers).toEqual(['1', '2']);
        events.push(`edit${orderNumbers.join(',')}`);
        await Promise.resolve();
        if (failure) throw new Error('edit uncertain');
        events.push('edit-closed');
        return { orderNumbers: [...orderNumbers], program: 'R5542INV', version: 'ODCTST01', submissionAcknowledged: true };
      };
      PrintInvoiceDomesticPage.prototype.runMany = async (orderNumbers, beforeSubmit, close) => {
        expect(close).toBe(false);
        await beforeSubmit!();
        events.push(`print${orderNumbers.join(',')}`);
        return { orderNumbers: [...orderNumbers], program: 'R55425653', version: 'ODC0001', submissionAcknowledged: true };
      };
      const pending = runInvoiceReportBatch(page, secondary, ['1', '2']);
      if (failure) await expect(pending).rejects.toThrow('edit uncertain');
      else await pending;
      expect(events).toEqual(failure ? ['edit1,2'] : ['edit1,2', 'edit-closed', 'print1,2']);
    } finally {
      InvoiceEditPage.prototype.runMany = edit;
      PrintInvoiceDomesticPage.prototype.runMany = printing;
      await context.close();
    }
  });
}
