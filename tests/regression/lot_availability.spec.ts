// File role: Verifies simulated OTC workflow behavior in lot_availability.spec.ts.

import { test, expect } from '@playwright/test';
import { LotAvailabilityCheck } from '../../src/utils/lot_availability';
import { LotPreparation } from '../../src/utils/lot_preparation';
import type { SalesOrderTestData } from '../../src/config/otc/48.config';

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
      item_number: 'A11212R', branch_plant: '1501', unit_of_measure: 'TN', location: 'PKG.COMP', lot_number: '491181', quantity_required: '75',
    };
    const availability = new LotAvailabilityCheck(page);
    const result = await availability.read(requirement);
    expect(result).toEqual({
      lot_exists: !['missing-lot', 'zero-count', 'totals-only'].includes(situation), location_exists: ['matching-location', 'held-lot', 'initialize-grid', 'other-lot-row', 'blank-available', 'whitespace-available', 'blank-onhand', 'whitespace-onhand'].includes(situation),
      lot_status_code: situation === 'held-lot' ? 'T' : '', on_hand_quantity: ['matching-location', 'held-lot', 'initialize-grid', 'other-lot-row', 'blank-available', 'whitespace-available'].includes(situation) ? '43.41' : '0',
    });
    await expect(frame.getByRole('textbox', { name: 'Item Number', exact: true })).toBeVisible();
    await availability.close();
    await expect(frame.getByRole('textbox', { name: 'Item Number', exact: true })).toHaveCount(0);
    if (['blank-available', 'whitespace-available', 'blank-onhand', 'whitespace-onhand'].includes(situation)) {
      let queries = 0;
      const additions: string[] = [];
      const input: SalesOrderTestData = {
        test_no: '1', header: { branch_plant: '1501', sold_to: '1', ship_to: '2', customer_po: 'TEST', requested_date: '12/08/2026' },
        details: [{ line_no: 1, ...requirement, quantity_ordered: requirement.quantity_required }],
        load_build: { vehicle_type: 'VEHICLE', mode_of_transport: 'HOP', carrier_number: '300005' }, others: [],
      };
      const prepared = await new LotPreparation({
        async read_on_hand() { return [queries++ === 0 ? result : { ...result, lot_status_code: '', on_hand_quantity: '75' }]; },
        async add_quantities(batch) { additions.push(...batch.map(entry => entry.quantity)); },
        async remove_lot_holds() { throw new Error('An existing lot must not be treated as newly created'); },
      }).prepare(input);
      expect(additions).toEqual([situation.endsWith('onhand') ? '75' : '31.59']);
      expect(queries).toBe(1);
      expect(prepared[0].on_hand_quantity).toBe('75');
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
      window.queries = []; window.find_lots = []; window.closes = 0;
      window.header_edits = { item: 0, branch: 0, unit: 0 };
      const item = document.getElementById('item'), branch = document.getElementById('branch'), unit = document.getElementById('unit'), lot = document.getElementById('lot');
      for (const input of [item, branch, unit]) input.oninput = () => window.header_edits[input.id]++;
      async function post() { await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' }); }
      document.getElementById('find').onclick = async () => { window.find_lots.push(lot.value); await post(); };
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
  const requirements = ['ITEM1', 'MISSING', 'ITEM2'].map((item_number, index) => ({
    item_number: item_number, branch_plant: String(1501 + index), unit_of_measure: index === 2 ? 'LB' : 'TN',
    lot_number: index === 1 ? 'ABSENT' : 'SAMELOT', location: 'PKG.COMP', quantity_required: '75',
  }));
  requirements.push({ ...requirements[2], lot_number: 'NEXTLOT' });
  const availability = new LotAvailabilityCheck(page);
  const observed: { item: string; exists: boolean }[] = [];
  const results = await availability.read_many(requirements.slice(0, 2), (requirement, result) => {
    observed.push({ item: requirement.item_number, exists: result.lot_exists });
  });
  expect(observed).toEqual([{ item: 'ITEM1', exists: true }, { item: 'MISSING', exists: false }]);
  results.push(await availability.read(requirements[2]));
  results.push(await availability.read(requirements[3]));
  expect(results).toEqual([
    { lot_exists: true, location_exists: true, lot_status_code: 'T', on_hand_quantity: '10' },
    { lot_exists: false, location_exists: false, lot_status_code: '', on_hand_quantity: '0' },
    { lot_exists: true, location_exists: true, lot_status_code: '', on_hand_quantity: '120' },
    { lot_exists: true, location_exists: true, lot_status_code: '', on_hand_quantity: '120' },
  ]);
  expect(await frame.evaluate(() => (window as unknown as { closes: number }).closes)).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { launches: number }).launches)).toBe(1);
  await availability.close();
  await availability.close();
  expect(await frame.evaluate(() => ({
    queries: (window as unknown as { queries: object[] }).queries,
    find_lots: (window as unknown as { find_lots: string[] }).find_lots,
    closes: (window as unknown as { closes: number }).closes,
    header_edits: (window as unknown as { header_edits: object }).header_edits,
  }))).toEqual({
    queries: requirements.map(req => ({ item: req.item_number, branch: req.branch_plant, unit: req.unit_of_measure, lot: req.lot_number })),
    find_lots: [], closes: 1, header_edits: { item: 3, branch: 3, unit: 2 },
  });
});
