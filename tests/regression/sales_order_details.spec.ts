// File role: Verifies simulated OTC workflow behavior in sales_order_details.spec.ts.

import { test, expect } from '@playwright/test';
import { SalesOrderEntryPage } from '../../src/pages/otc/48/02_sales_order_entry';
import type { SalesOrderTestData } from '../../src/config/otc/48.config';

test('fills Excel location and lot after price and before promised delivery on every line', async ({ page }) => {
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe');
  if (!frame) throw new Error('Missing application frame.');
  const columns = [
    'Quantity Ordered', 'UoM', 'Item Number', 'Unit Price',
    'Unused5', 'Unused6', 'Unused7', 'Unused8', 'Unused9', 'Unused10', 'Unused11',
    'Location', 'Lot Serial Number', 'Promised Delivery Date',
  ];
  const headers = columns.map((name, position) =>
    `<td class="JSGridHeaderCell" colindex="${position + 100}">${name}</td>`).join('');
  const rows = [0, 1].map(row => `<tr id="G0_188_20_R${row}">${columns.map((name, position) =>
    `<td colindex="${position + 100}"><div><input class="JSTextfield" data-row="${row}" data-column="${name}"></div></td>`)
    .join('')}</tr>`).join('');
  await frame.setContent(`
    <label>OrderDate<input value="12/08/2026"></label>
    <div id="jdeGridHeaderBack0_188_20"><table><tr id="hdrRow0_188_20">${headers}</tr></table></div>
    <div id="jdeGridBack0_188_20"><table>${rows}</table></div>
    <script>
      window.edits = [];
      for (const input of document.querySelectorAll('.JSTextfield')) {
        input.onblur = () => {
          if (input.value) window.edits.push({ row: Number(input.dataset.row), column: input.dataset.column, value: input.value });
        };
      }
    </script>
  `);
  const data: SalesOrderTestData = {
    test_no: '1',
    header: { branch_plant: '1501', sold_to: '1', ship_to: '2', customer_po: 'TEST', requested_date: '12/08/2026' },
    details: [
      { line_no: 1, quantity_ordered: '50', unit_of_measure: 'TN', item_number: 'ITEM1', unit_price: '10', location: 'PKG.COMP    .', lot_number: '000123' },
      { line_no: 2, quantity_ordered: '25', unit_of_measure: 'TN', item_number: 'ITEM2', location: 'OTHER.LOC', lot_number: '000456' },
    ],
    load_build: { vehicle_type: 'VEHICLE', mode_of_transport: 'HOP', carrier_number: '300005' },
    others: [],
  };
  let release_stock!: () => void;
  let waiting_for_stock = false;
  let release_second!: () => void;
  const second_stock = new Promise<void>(resolve => { release_second = resolve; });
  const requested_lots: string[] = [];
  const stock_ready = new Promise<void>(resolve => { release_stock = resolve; });
  const sales = new SalesOrderEntryPage(page, undefined, async requirement => {
    requested_lots.push(requirement.lot_number);
    expect(requirement.branch_plant).toBe('1501');
    waiting_for_stock = true;
    await (requirement.lot_number === '000123' ? stock_ready : second_stock);
  });
  await sales.calculate_delivery_date();
  const details = sales.enter_details(data);
  // Each preceding grid edit now also waits for JDE loading/validation.
  await expect.poll(() => waiting_for_stock, { timeout: 15_000 }).toBe(true);
  const preceding_edits = await frame.evaluate(() => (window as unknown as { edits: { column: string }[] }).edits);
  expect(preceding_edits.map(edit => edit.column)).toEqual(['Item Number', 'Quantity Ordered', 'UoM', 'Item Number', 'Unit Price', 'Location']);
  release_stock();
  await expect.poll(() => requested_lots.length).toBe(2);
  const intermediate = await frame.evaluate(() => (window as unknown as { edits: { row: number; column: string }[] }).edits);
  expect(intermediate.some(edit => edit.row === 0 && edit.column === 'Lot Serial Number')).toBe(true);
  expect(intermediate.some(edit => edit.row === 1 && edit.column === 'Lot Serial Number')).toBe(false);
  release_second();
  await details;
  expect(await frame.evaluate(() => (window as unknown as { edits: object[] }).edits)).toEqual([
    { row: 0, column: 'Item Number', value: 'ITEM1' },
    { row: 0, column: 'Quantity Ordered', value: '50' },
    { row: 0, column: 'UoM', value: 'TN' },
    { row: 0, column: 'Item Number', value: 'ITEM1' },
    { row: 0, column: 'Unit Price', value: '10' },
    { row: 0, column: 'Location', value: 'PKG.COMP    .' },
    { row: 0, column: 'Lot Serial Number', value: '000123' },
    { row: 0, column: 'Promised Delivery Date', value: '12/22/2026' },
    { row: 1, column: 'Item Number', value: 'ITEM2' },
    { row: 1, column: 'Quantity Ordered', value: '25' },
    { row: 1, column: 'UoM', value: 'TN' },
    { row: 1, column: 'Item Number', value: 'ITEM2' },
    { row: 1, column: 'Location', value: 'OTHER.LOC' },
    { row: 1, column: 'Lot Serial Number', value: '000456' },
    { row: 1, column: 'Promised Delivery Date', value: '12/22/2026' },
  ]);
});
