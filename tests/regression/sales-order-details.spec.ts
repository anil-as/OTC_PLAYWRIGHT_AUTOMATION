import { test, expect } from '@playwright/test';
import { SalesOrderEntryPage } from '../../src/pages/OTC/48/02_SALES_ORDER_ENTRY';
import type { SalesOrderTestData } from '../../src/config/OTC/48.config';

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
    testNo: '1',
    header: { branchPlant: '1501', soldTo: '1', shipTo: '2', customerPO: 'TEST', requestedDate: '12/08/2026' },
    details: [
      { lineNo: 1, quantityOrdered: '50', unitOfMeasure: 'TN', itemNumber: 'ITEM1', unitPrice: '10', location: 'PKG.COMP    .', lotNumber: '000123' },
      { lineNo: 2, quantityOrdered: '25', unitOfMeasure: 'TN', itemNumber: 'ITEM2', location: 'OTHER.LOC', lotNumber: '000456' },
    ],
    loadBuild: { vehicleType: 'VEHICLE', modeOfTransport: 'HOP', carrierNumber: '300005' },
    others: [],
  };
  let releaseStock!: () => void;
  let waitingForStock = false;
  let releaseSecond!: () => void;
  const secondStock = new Promise<void>(resolve => { releaseSecond = resolve; });
  const requestedLots: string[] = [];
  const stockReady = new Promise<void>(resolve => { releaseStock = resolve; });
  const sales = new SalesOrderEntryPage(page, undefined, async requirement => {
    requestedLots.push(requirement.lotNumber);
    expect(requirement.branchPlant).toBe('1501');
    waitingForStock = true;
    await (requirement.lotNumber === '000123' ? stockReady : secondStock);
  });
  await sales.calculateDeliveryDate();
  const details = sales.enterDetails(data);
  // Each preceding grid edit now also waits for JDE loading/validation.
  await expect.poll(() => waitingForStock, { timeout: 15_000 }).toBe(true);
  const precedingEdits = await frame.evaluate(() => (window as unknown as { edits: { column: string }[] }).edits);
  expect(precedingEdits.map(edit => edit.column)).toEqual(['Quantity Ordered', 'UoM', 'Item Number', 'Unit Price', 'Location']);
  releaseStock();
  await expect.poll(() => requestedLots.length).toBe(2);
  const intermediate = await frame.evaluate(() => (window as unknown as { edits: { row: number; column: string }[] }).edits);
  expect(intermediate.some(edit => edit.row === 0 && edit.column === 'Lot Serial Number')).toBe(true);
  expect(intermediate.some(edit => edit.row === 1 && edit.column === 'Lot Serial Number')).toBe(false);
  releaseSecond();
  await details;
  expect(await frame.evaluate(() => (window as unknown as { edits: object[] }).edits)).toEqual([
    { row: 0, column: 'Quantity Ordered', value: '50' },
    { row: 0, column: 'UoM', value: 'TN' },
    { row: 0, column: 'Item Number', value: 'ITEM1' },
    { row: 0, column: 'Unit Price', value: '10' },
    { row: 0, column: 'Location', value: 'PKG.COMP    .' },
    { row: 0, column: 'Lot Serial Number', value: '000123' },
    { row: 0, column: 'Promised Delivery Date', value: '12/22/2026' },
    { row: 1, column: 'Quantity Ordered', value: '25' },
    { row: 1, column: 'UoM', value: 'TN' },
    { row: 1, column: 'Item Number', value: 'ITEM2' },
    { row: 1, column: 'Location', value: 'OTHER.LOC' },
    { row: 1, column: 'Lot Serial Number', value: '000456' },
    { row: 1, column: 'Promised Delivery Date', value: '12/22/2026' },
  ]);
});
