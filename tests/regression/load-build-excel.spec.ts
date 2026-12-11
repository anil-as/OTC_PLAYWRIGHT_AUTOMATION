import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import { readLoadBuildTestData, readSalesOrderTestData } from '../../src/utils/excelReader';
import { LoadBuildPage } from '../../src/pages/OTC/48/05_LOAD_BUILD';

function workbook(file: string, fieldOverrides: Record<string, string> = {}, duplicate = false) {
  const headers = [
    { TestNo: '1', BranchPlant: '1501', SoldTo: '1', ShipTo: '2', CustomerPO: 'A', RequestedDate: '12/08/2026',
      VehicleType: 'FIRST', ModeOfTrn: 'A', CarrierNumber: '999999' },
    { TestNo: '2', BranchPlant: '1501', SoldTo: '3', ShipTo: '4', CustomerPO: 'B', RequestedDate: '12/08/2026',
      VehicleType: ' TANK42 ', ModeOfTrn: ' TRK ', CarrierNumber: '000123', ...fieldOverrides },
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

test('uses the selected Header row for Load Build fields and preserves carrier leading zeros', async ({ page }, testInfo) => {
  const file = testInfo.outputPath('inputs.xlsx');
  workbook(file);
  const data = readSalesOrderTestData('2', file);
  expect(data.loadBuild).toEqual({ vehicleType: 'TANK42', modeOfTransport: 'TRK', carrierNumber: '000123' });
  expect(readLoadBuildTestData('2', file)).toEqual(data.loadBuild);
  expect(data.details[0].location).toBe('PKG.COMP    .');
  expect(data.details[0].lotNumber).toBe('000123');
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe');
  if (!frame) throw new Error('Missing test application frame.');
  await frame.setContent(`
    <label>Vehicle Type<input></label>
    <label>Mode of Trn<input></label>
    <label>Carrier Number<input></label>
  `);
  await new LoadBuildPage(page).enterLoadHeader(data.loadBuild);
  await expect(frame.getByRole('textbox', { name: 'Vehicle Type', exact: true })).toHaveValue('TANK42');
  await expect(frame.getByRole('textbox', { name: 'Mode of Trn', exact: true })).toHaveValue('TRK');
  await expect(frame.getByRole('textbox', { name: 'Carrier Number', exact: true })).toHaveValue('000123');
});

for (const column of ['VehicleType', 'ModeOfTrn', 'CarrierNumber']) {
  test(`rejects a blank ${column} before starting the workflow`, async ({}, testInfo) => {
    const file = testInfo.outputPath('inputs.xlsx');
    workbook(file, { [column]: ' ' });
    expect(() => readSalesOrderTestData('2', file)).toThrow(`Header / TestNo 2: ${column} is required.`);
    expect(() => readLoadBuildTestData('2', file)).toThrow(`${column} is required.`);
  });
}

test('rejects duplicate Header rows for the selected TestNo', async ({}, testInfo) => {
  const file = testInfo.outputPath('inputs.xlsx');
  workbook(file, {}, true);
  expect(() => readLoadBuildTestData('2', file)).toThrow('exactly one Header row; found 2');
});
