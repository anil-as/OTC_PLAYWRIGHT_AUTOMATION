import { test, expect } from '@playwright/test';
import { LotAvailabilityCheck } from '../../src/utils/LotAvailability';
import { LotPreparation } from '../../src/utils/LotPreparation';
import type { SalesOrderTestData } from '../../src/config/OTC/48.config';

for (const situation of ['matching-location', 'held-lot', 'initialize-grid', 'blank-available', 'whitespace-available', 'blank-onhand', 'whitespace-onhand', 'missing-lot', 'other-location', 'zero-count', 'other-lot-row', 'totals-only'] as const) {
  test(`reads P41202 ${situation} using On Hand`, async ({ page }) => {
    await page.route('http://jde.test/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
    await page.goto('http://jde.test/');
    await page.setContent('<button id="drop_mainmenu">Menu</button><label>Fast Path<input></label><iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe');
    if (!frame) throw new Error('Missing application frame');
    await frame.setContent(`
      <div id="formHeading">Item Availability</div>
      <label>Item Number<input></label><label>Branch/Plant<input></label><label>U/M<input></label>
      <label>Lot/Serial<input id="lot" style="${situation === 'initialize-grid' ? 'display:none' : ''}"></label>
      <button id="find" aria-label="Find (Ctrl+Alt+I)">Find</button>
      <button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button>
      <div id="jdeGridBack0_319"></div><div id="jdeGridHeaderBack0_319"><table><tr id="hdrRow0_319">
        <td class="JSGridHeaderCell" colindex="0">Location</td>
        <td class="JSGridHeaderCell" colindex="4"><div id="HDR_DIV0_319.4">On Hand</div></td>
        <td class="JSGridHeaderCell" colindex="2"><div id="HDR_DIV0_319.2">Available</div></td>
        <td class="JSGridHeaderCell" colindex="5">Committed</td>
        <td class="JSGridHeaderCell" colindex="9">Lot/Serial</td>
        <td class="JSGridHeaderCell" colindex="12">Lot Status<br>Code</td>
      </tr><tbody id="results"></tbody></table></div><div id="status"></div>
      <script>
        async function post() { await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' }); }
        document.getElementById('find').onclick = async () => { await post(); document.getElementById('lot').style.display = ''; };
        document.getElementById('lot').onkeydown = async event => {
          if (event.key !== 'Enter') return;
          await post();
          if (${situation === 'missing-lot' || situation === 'zero-count'}) document.getElementById('status').textContent = '${situation === 'zero-count' ? 'Records 0' : 'No records found'}';
          else if (${situation === 'totals-only'}) {
            document.getElementById('status').textContent = 'Records 1 - 1';
            document.getElementById('results').innerHTML = '<tr id="G0_319_R0"><td colindex="0"><a>GRAND TOTAL:</a></td><td colindex="2"></td><td colindex="9"></td></tr>';
          }
          else document.getElementById('results').innerHTML = '<tr id="G0_319_R0">' +
            '<td colindex="0">${situation === 'other-location' ? 'OTHER.LOC' : 'PKG.COMP    .'}</td>' +
            '<td colindex="4">${situation === 'blank-onhand' ? '' : situation === 'whitespace-onhand' ? '   ' : '43.41'}</td><td colindex="2">${situation === 'blank-available' ? '' : situation === 'whitespace-available' ? '   ' : '22.36'}</td><td colindex="5">21.05</td>' +
            '<td colindex="9">' + event.target.value + '</td><td colindex="12">${situation === 'held-lot' ? ' T ' : ''}</td></tr>' +
            '${situation === 'other-lot-row' ? '<tr id="G0_319_R1"><td colindex="0">OTHER.LOC</td><td colindex="2">999</td><td colindex="9">OTHER-LOT</td><td colindex="12">T</td></tr>' : ''}';
        };
        document.getElementById('close').onclick = () => document.body.innerHTML = '';
      </script>
    `);
    const requirement = {
      itemNumber: 'A11212R', branchPlant: '1501', unitOfMeasure: 'TN', location: 'PKG.COMP', lotNumber: '491181', quantityRequired: '75',
    };
    const availability = new LotAvailabilityCheck(page);
    const result = await availability.read(requirement);
    expect(result).toEqual({
      lotExists: !['missing-lot', 'zero-count', 'totals-only'].includes(situation), locationExists: ['matching-location', 'held-lot', 'initialize-grid', 'other-lot-row', 'blank-available', 'whitespace-available', 'blank-onhand', 'whitespace-onhand'].includes(situation),
      lotStatusCode: situation === 'held-lot' ? 'T' : '', onHandQuantity: ['matching-location', 'held-lot', 'initialize-grid', 'other-lot-row', 'blank-available', 'whitespace-available'].includes(situation) ? '43.41' : '0',
    });
    await expect(frame.getByRole('textbox', { name: 'Item Number', exact: true })).toBeVisible();
    await availability.close();
    await expect(frame.getByRole('textbox', { name: 'Item Number', exact: true })).toHaveCount(0);
    if (['blank-available', 'whitespace-available', 'blank-onhand', 'whitespace-onhand'].includes(situation)) {
      let queries = 0;
      const additions: string[] = [];
      const input: SalesOrderTestData = {
        testNo: '1', header: { branchPlant: '1501', soldTo: '1', shipTo: '2', customerPO: 'TEST', requestedDate: '12/08/2026' },
        details: [{ lineNo: 1, ...requirement, quantityOrdered: requirement.quantityRequired }],
        loadBuild: { vehicleType: 'VEHICLE', modeOfTransport: 'HOP', carrierNumber: '300005' }, others: [],
      };
      const prepared = await new LotPreparation({
        async readOnHand() { return [queries++ === 0 ? result : { ...result, lotStatusCode: '', onHandQuantity: '75' }]; },
        async addQuantities(batch) { additions.push(...batch.map(entry => entry.quantity)); },
        async removeLotHolds() { throw new Error('An existing lot must not be treated as newly created'); },
      }).prepare(input);
      expect(additions).toEqual([situation.endsWith('onhand') ? '75' : '31.59']);
      expect(queries).toBe(1);
      expect(prepared[0].onHandQuantity).toBe('75');
    }
  });
}

test('P41202 stays open across batch and individual calls while each line replaces the fields and lot', async ({ page }) => {
  await page.route('http://jde.test/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
  await page.goto('http://jde.test/');
  await page.setContent('<button id="drop_mainmenu">Menu</button><label>Fast Path<input id="fastpath"></label><iframe name="e1menuAppIframe"></iframe>');
  await page.evaluate(() => {
    const state = window as unknown as { launches: number };
    state.launches = 0;
    document.getElementById('fastpath')!.addEventListener('keydown', event => {
      if ((event as KeyboardEvent).key === 'Enter') state.launches++;
    });
  });
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe')!;
  await frame.setContent(`
    <div id="formHeading">Item Availability</div>
    <label>Item Number<input id="item"></label><label>Branch/Plant<input id="branch"></label><label>U/M<input id="unit"></label>
    <label>Lot/Serial<input id="lot"></label><button id="find" aria-label="Find (Ctrl+Alt+I)">Find</button>
    <button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button>
    <div id="jdeGridBack0_319"></div><div id="jdeGridHeaderBack0_319"><table><tr id="hdrRow0_319">
      <td class="JSGridHeaderCell" colindex="0">Location</td><td class="JSGridHeaderCell" colindex="4">On<br>Hand</td>
      <td class="JSGridHeaderCell" colindex="2">Available</td><td class="JSGridHeaderCell" colindex="9">Lot/Serial</td>
      <td class="JSGridHeaderCell" colindex="12">Lot Status Code</td>
    </tr><tbody id="results"></tbody></table></div><div id="status"></div>
    <script>
      window.queries = []; window.findLots = []; window.closes = 0;
      window.headerEdits = { item: 0, branch: 0, unit: 0 };
      const item = document.getElementById('item'), branch = document.getElementById('branch'), unit = document.getElementById('unit'), lot = document.getElementById('lot');
      for (const input of [item, branch, unit]) input.oninput = () => window.headerEdits[input.id]++;
      async function post() { await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' }); }
      document.getElementById('find').onclick = async () => { window.findLots.push(lot.value); await post(); };
      lot.onkeydown = async event => {
        if (event.key !== 'Enter') return;
        const query = { item: item.value, branch: branch.value, unit: unit.value, lot: lot.value };
        window.queries.push(query); await post();
        document.getElementById('status').textContent = query.item === 'MISSING' ? 'No records found' : '';
        document.getElementById('results').innerHTML = query.item === 'MISSING' ? '' :
          '<tr id="G0_319_R0"><td colindex="0">PKG.COMP</td><td colindex="4">' + (query.item === 'ITEM1' ? '10' : '120') +
          '</td><td colindex="2">999</td><td colindex="9">' + query.lot + '</td><td colindex="12">' + (query.item === 'ITEM1' ? 'T' : '') + '</td></tr>';
      };
      document.getElementById('close').onclick = () => { window.closes++; document.body.innerHTML = ''; };
    </script>
  `);
  const requirements = ['ITEM1', 'MISSING', 'ITEM2'].map((itemNumber, index) => ({
    itemNumber, branchPlant: String(1501 + index), unitOfMeasure: index === 2 ? 'LB' : 'TN',
    lotNumber: index === 1 ? 'ABSENT' : 'SAMELOT', location: 'PKG.COMP', quantityRequired: '75',
  }));
  requirements.push({ ...requirements[2], lotNumber: 'NEXTLOT' });
  const availability = new LotAvailabilityCheck(page);
  const observed: { item: string; exists: boolean }[] = [];
  const results = await availability.readMany(requirements.slice(0, 2), (requirement, result) => {
    observed.push({ item: requirement.itemNumber, exists: result.lotExists });
  });
  expect(observed).toEqual([{ item: 'ITEM1', exists: true }, { item: 'MISSING', exists: false }]);
  results.push(await availability.read(requirements[2]));
  results.push(await availability.read(requirements[3]));
  expect(results).toEqual([
    { lotExists: true, locationExists: true, lotStatusCode: 'T', onHandQuantity: '10' },
    { lotExists: false, locationExists: false, lotStatusCode: '', onHandQuantity: '0' },
    { lotExists: true, locationExists: true, lotStatusCode: '', onHandQuantity: '120' },
    { lotExists: true, locationExists: true, lotStatusCode: '', onHandQuantity: '120' },
  ]);
  expect(await frame.evaluate(() => (window as unknown as { closes: number }).closes)).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { launches: number }).launches)).toBe(1);
  await availability.close();
  await availability.close();
  expect(await frame.evaluate(() => ({
    queries: (window as unknown as { queries: object[] }).queries,
    findLots: (window as unknown as { findLots: string[] }).findLots,
    closes: (window as unknown as { closes: number }).closes,
    headerEdits: (window as unknown as { headerEdits: object }).headerEdits,
  }))).toEqual({
    queries: requirements.map(req => ({ item: req.itemNumber, branch: req.branchPlant, unit: req.unitOfMeasure, lot: req.lotNumber })),
    findLots: [], closes: 1, headerEdits: { item: 3, branch: 3, unit: 2 },
  });
});
