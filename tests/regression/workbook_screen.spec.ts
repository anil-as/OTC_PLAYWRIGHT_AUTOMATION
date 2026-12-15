import { test as base, expect } from '@playwright/test';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { create_api } from '../../src/api/app';
import { sample_workbook } from '../../src/api/workbooks';

const test = base.extend<{ workbook_service: string }>({
  workbook_service: async ({ context }, use, test_info) => {
    const api = create_api({ data_directory: test_info.outputPath('service'), token: 'browser-test-token-not-a-real-credential' });
    api.server.listen(0, '127.0.0.1');
    await once(api.server, 'listening');
    const address = api.server.address();
    if (!address || typeof address === 'string') throw new Error('Missing local test server address.');
    try { await use(`http://127.0.0.1:${address.port}`); }
    finally {
      // Chromium can retain speculative connections; release this test's client before its server.
      try { await context.close(); }
      finally { await api.close(); }
    }
  },
});

test('downloads fresh sample workbooks repeatedly and opens the native chooser to select one', async ({ page, workbook_service }, test_info) => {
  await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }));
  await page.goto(workbook_service);
  await expect(page.getByRole('heading', { name: 'Start with your Excel workbook.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview selection' })).toBeDisabled();
  const files: string[] = [];
  for (let index = 0; index < 2; index++) {
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download sample Excel' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('sales_order_entry_sample.xlsx');
    const file = test_info.outputPath(`sample_${index}.xlsx`);
    await download.saveAs(file);
    files.push(file);
    const book = XLSX.read(readFileSync(file), { type: 'buffer' });
    expect(book.SheetNames).toEqual(['Header', 'Detail', 'Others']);
    expect(XLSX.utils.sheet_to_json(book.Sheets.Header)).toHaveLength(3);
  }
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose Excel file' }).click();
  await (await choosing).setFiles(files[0]);
  await expect(page.getByText('3 matching cases ready to use.', { exact: true })).toBeVisible();
  await expect(page.locator('#selected_file')).toHaveText('sample_0.xlsx');
  await expect(page.locator('#preview_rows tr')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Preview selection' })).toBeEnabled();
  // Even the local API bearer token is never exposed in the browser's DOM or readable cookies.
  expect(await page.content()).not.toContain('browser-test-token-not-a-real-credential');
  expect(await page.evaluate(() => document.cookie)).toBe('');
  await page.screenshot({ path: test_info.outputPath('workbook_screen.png'), fullPage: true });
});

test('rejects invalid files, accepts a replacement and clears stale rows on invalid filters', async ({ page, workbook_service }) => {
  await page.goto(workbook_service);
  await page.getByLabel('Excel workbook', { exact: true }).setInputFiles({ name: 'invalid.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('invalid') });
  await expect(page.getByRole('alert')).toContainText('Upload an .xlsx workbook');
  await expect(page.getByRole('button', { name: 'Preview selection' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Download sample Excel' })).toBeEnabled();
  await page.getByLabel('Excel workbook', { exact: true }).setInputFiles({ name: 'révision_测试.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: sample_workbook() });
  await expect(page.getByText('3 matching cases ready to use.', { exact: true })).toBeVisible();
  await expect(page.locator('#selected_file')).toHaveText('révision_测试.xlsx');
  await page.getByLabel('Test numbers', { exact: true }).fill('1,3');
  await page.locator('#date_filter').fill('2026-12-15');
  await page.getByRole('button', { name: 'Preview selection' }).click();
  await expect(page.getByText('2 matching cases ready to use.', { exact: true })).toBeVisible();
  await page.locator('#date_filter').fill('2026-12-16');
  await page.getByRole('button', { name: 'Preview selection' }).click();
  await expect(page.getByRole('alert')).toContainText('No workflow TestNos match');
  await expect(page.locator('#preview_rows tr')).toHaveCount(0);
  await expect(page.locator('#preview_table')).toBeHidden();
});

test('permits choosing the same filename again after its contents change', async ({ page, workbook_service }) => {
  await page.goto(workbook_service);
  const file = { name: 'edited.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: sample_workbook() };
  await page.getByLabel('Excel workbook', { exact: true }).setInputFiles(file);
  await expect(page.getByText('3 matching cases ready to use.', { exact: true })).toBeVisible();
  await page.getByLabel('Excel workbook', { exact: true }).setInputFiles({ ...file, buffer: Buffer.from('damaged after edit') });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('#preview_rows tr')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Preview selection' })).toBeDisabled();
});

test('uses Save As when available and treats cancellation as a normal user choice', async ({ page, workbook_service }) => {
  await page.addInitScript(() => {
    let calls = 0;
    Object.defineProperty(window, 'showSaveFilePicker', { value: async (options: { suggestedName: string }) => {
      calls++;
      if (calls > 1) throw new DOMException('Cancelled', 'AbortError');
      (window as unknown as { suggested_name: string }).suggested_name = options.suggestedName;
      return { createWritable: async () => ({
        write: async (blob: Blob) => { (window as unknown as { sample_size: number }).sample_size = blob.size; },
        close: async () => {}, abort: async () => {},
      }) };
    } });
  });
  await page.goto(workbook_service);
  await page.getByRole('button', { name: 'Download sample Excel' }).click();
  await expect(page.locator('#download_status')).toContainText('Sample saved.');
  expect(await page.evaluate(() => (window as unknown as { suggested_name: string }).suggested_name)).toBe('sales_order_entry_sample.xlsx');
  expect(await page.evaluate(() => (window as unknown as { sample_size: number }).sample_size)).toBeGreaterThan(1000);
  await page.getByRole('button', { name: 'Download sample Excel' }).click();
  await expect(page.locator('#download_status')).toContainText('Save cancelled.');
  await expect(page.getByRole('button', { name: 'Download sample Excel' })).toBeEnabled();
});
