// File role: Verifies simulated OTC workflow behavior in load_build_excel.spec.ts.

import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import { read_load_build_test_data, read_sales_order_test_data } from '../../src/utils/excel_reader';
import { LoadBuildPage } from '../../src/pages/otc/48/05_load_build';

function workbook(file: string, field_overrides: Record<string, string> = {}, duplicate = false) {
  const headers = [
    { TestNo: '1', BranchPlant: '1501', SoldTo: '1', ShipTo: '2', CustomerPO: 'A', RequestedDate: '12/08/2026',
      VehicleType: 'FIRST', ModeOfTrn: 'A', CarrierNumber: '999999' },
    { TestNo: '2', BranchPlant: '1501', SoldTo: '3', ShipTo: '4', CustomerPO: 'B', RequestedDate: '12/08/2026',
      VehicleType: ' TANK42 ', ModeOfTrn: ' TRK ', CarrierNumber: '000123', ...field_overrides },
  ];
  if (duplicate) headers.push({ ...headers[1] });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(headers), 'Header');
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet([
    { TestNo: '2', LineNo: '1', QuantityOrdered: '5', UnitOfMeasure: 'TN', ItemNumber: 'TEST', Location: 'PKG.COMP    .', LotNumber: '000123' },
  ]), 'Detail');
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet([{ TestNo: '2' }]), 'Others');
  mkdirSync(dirname(file), { recursive: true });
  XLSX.writeFile(book, file);
}

test('uses the selected Header row for Load Build fields and preserves carrier leading zeros', async ({ page }, test_info) => {
  const file = test_info.outputPath('inputs.xlsx');
  workbook(file);
  const data = read_sales_order_test_data('2', file);
  expect(data.load_build).toEqual({ vehicle_type: 'TANK42', mode_of_transport: 'TRK', carrier_number: '000123' });
  expect(read_load_build_test_data('2', file)).toEqual(data.load_build);
  expect(data.details[0].location).toBe('PKG.COMP    .');
  expect(data.details[0].lot_number).toBe('000123');
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe');
  if (!frame) throw new Error('Missing test application frame.');
  await frame.setContent(`
    <label>Vehicle Type<input></label>
    <label>Mode of Trn<input></label>
    <label>Carrier Number<input></label>
  `);
  await new LoadBuildPage(page).enter_load_header(data.load_build);
  await expect(frame.getByRole('textbox', { name: 'Vehicle Type', exact: true })).toHaveValue('TANK42');
  await expect(frame.getByRole('textbox', { name: 'Mode of Trn', exact: true })).toHaveValue('TRK');
  await expect(frame.getByRole('textbox', { name: 'Carrier Number', exact: true })).toHaveValue('000123');
});

for (const column of ['VehicleType', 'ModeOfTrn', 'CarrierNumber']) {
  test(`rejects a blank ${column} before starting the workflow`, async ({}, test_info) => {
    const file = test_info.outputPath('inputs.xlsx');
    workbook(file, { [column]: ' ' });
    expect(() => read_sales_order_test_data('2', file)).toThrow(`Header / TestNo 2: ${column} is required.`);
    expect(() => read_load_build_test_data('2', file)).toThrow(`${column} is required.`);
  });
}

test('rejects duplicate Header rows for the selected TestNo', async ({}, test_info) => {
  const file = test_info.outputPath('inputs.xlsx');
  workbook(file, {}, true);
  expect(() => read_load_build_test_data('2', file)).toThrow('exactly one Header row; found 2');
});
