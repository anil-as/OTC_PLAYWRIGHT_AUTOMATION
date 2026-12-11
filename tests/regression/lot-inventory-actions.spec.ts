import { test, expect } from '@playwright/test';
import { InventoryAdjustment } from '../../src/utils/InventoryAdjustment';
import { LotHoldRemoval } from '../../src/utils/LotHoldRemoval';
import { currentJdeDate } from '../../src/utils/dates';

const requirement = { itemNumber: 'A11212R', branchPlant: '1501', location: 'PKG.COMP    .', lotNumber: '491181', unitOfMeasure: 'TN', quantityRequired: '75' };

for (const scenario of ['after-submit', 'before-submit', 'batch', 'different-branches', 'row-error'] as const) {
  test(`P4114 enters successive grid rows before saving: ${scenario}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.route('http://jde.test/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
    await page.goto('http://jde.test/');
    await page.setContent('<button id="drop_mainmenu">Menu</button><label>Fast Path<input></label><iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe')!;
    const names = ['Select', 'Icon', 'Item Number', 'Description', 'Quantity', 'UM', 'Unit Cost', 'Amount', 'Country of Origin', 'Country of Origin Description', 'Location', 'Lot Serial Number'];
    const headings = names.map((name, position) => `<td class="JSGridHeaderCell" colindex="${position + 50}">${name}</td>`).join('');
    const entry = `
      <style>td { height: 24px; min-width: 65px; } .JSTextfield { width: 70px; }</style>
      <div id="formHeading">Inventory Adjustment</div>
      <label>Branch/Plant<input id="branch"></label><label>Transaction Date<input id="date"></label><label>G/L Date<input id="gl"></label>
      <div id="jdeGridHeaderBack0_1"><table><tr id="hdrRow0_1">${headings}</tr></table></div>
      <div id="jdeGridBack0_1"><table><tbody id="rows"></tbody></table></div>
      <div id="jdeINYFE"></div><input type="checkbox" aria-label="Select all fetched records">
      <button id="ok" aria-label="OK (Ctrl+Alt+O)">OK</button><button id="cancel" aria-label="Cancel (Ctrl+Alt+L)">Cancel</button>
    `;
    await frame.setContent(`
      <div id="formHeading">Work With Adjustments</div><button id="add" aria-label="Add (Ctrl+Alt+A)">Add</button>
      <script>
        const names = ${JSON.stringify(names)};
        window.okCount = 0; window.documents = []; window.applicationClosed = false; window.addCount = 0;
        window.rows = [{}]; window.activeRow = -1; window.committed = new Set(); window.rowVisits = []; window.firstSubmit = [];
        let entryOkCount = 0;
        async function post() { await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' }); }
        function rowHtml(row, index) {
          return '<tr id="G0_1_R' + index + '">' + names.map((name, position) => {
            const editable = position >= 2 && !name.startsWith('Country of Origin');
            return '<td colindex="' + (position + 50) + '">' + (editable && window.activeRow === index
              ? '<div><input class="JSTextfield" data-row="' + index + '" data-field="' + name + '" value="' + (row[name] || '') + '"></div>'
              : (row[name] || '')) + '</td>';
          }).join('') + '</tr>';
        }
        function renderRows() {
          document.getElementById('rows').innerHTML = window.rows.map(rowHtml).join('');
        }
        function warning() {
          document.getElementById('jdeINYFE').textContent = 'This form has 0 Errors 1 Warnings New lot confirmation';
        }
        document.addEventListener('click', event => {
          const cell = event.target.closest('td[colindex]');
          const row = cell && cell.closest('tr[id^="G0_1_R"]');
          if (!row) return;
          const index = Number(row.id.split('_R')[1]);
          if (window.activeRow === index) return;
          if (window.activeRow >= 0 && window.rows[window.activeRow]['Item Number']) window.committed.add(window.activeRow);
          window.activeRow = index; window.rowVisits.push(index); renderRows();
        });
        document.addEventListener('input', event => {
          const input = event.target;
          if (input.matches('.JSTextfield')) window.rows[Number(input.dataset.row)][input.dataset.field] = input.value;
        });
        document.addEventListener('focusout', event => {
          const input = event.target;
          if (!input.matches('.JSTextfield') || input.dataset.field !== 'Lot Serial Number' || !input.value) return;
          if (${scenario === 'row-error'} && Number(input.dataset.row) === 1) {
            document.getElementById('jdeINYFE').textContent = 'This form has 1 Errors 0 Warnings Invalid second lot';
            return;
          }
          const next = Number(input.dataset.row) + 1;
          if (!window.rows[next]) {
            window.rows.push({}); document.getElementById('rows').insertAdjacentHTML('beforeend', rowHtml({}, next));
          }
          if (${scenario !== 'after-submit'}) warning();
        });
        function inquiry() {
          document.body.innerHTML = '<div id="formHeading">Work With Adjustments</div>' +
            '<button aria-label="Add (Ctrl+Alt+A)">Add</button><button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button>';
          document.getElementById('close').onclick = () => { window.applicationClosed = true; document.body.innerHTML = ''; };
        }
        document.getElementById('add').onclick = async () => {
          window.addCount++; await post(); document.body.innerHTML = ${JSON.stringify(entry)}; renderRows();
          document.getElementById('ok').onclick = async () => {
            window.okCount++; entryOkCount++; await post();
            const populated = window.rows.map((row, index) => ({ row, index })).filter(entry => entry.row['Item Number']);
            if (populated.some(entry => !window.committed.has(entry.index))) {
              document.getElementById('jdeINYFE').textContent = 'This form has 1 Errors 0 Warnings Click the next row before OK';
              return;
            }
            if (entryOkCount === 1) {
              window.firstSubmit.push({ rows: populated.map(entry => ({ ...entry.row })), visits: [...window.rowVisits] });
              warning(); return;
            }
            const branch = document.getElementById('branch').value;
            const date = document.getElementById('date').value, gl = document.getElementById('gl').value;
            window.documents.push(populated.map(entry => Object.fromEntries([
              ...names.filter(name => name !== 'Select' && name !== 'Icon' && !name.startsWith('Country of Origin')).map(name => [name, entry.row[name] || '']),
              ['branch', branch], ['date', date], ['gl', gl],
            ])));
            // Saving removes every editor. The next document must explicitly activate a row.
            window.rows = [{}]; window.activeRow = -1; window.committed.clear(); window.rowVisits = []; entryOkCount = 0;
            document.getElementById('jdeINYFE').textContent = ''; renderRows();
          };
          document.getElementById('cancel').onclick = inquiry;
        };
      </script>
    `);
    const multiple = ['batch', 'different-branches', 'row-error'].includes(scenario);
    const second = { ...requirement, itemNumber: 'SECOND', branchPlant: scenario === 'different-branches' ? '2501' : '1501', lotNumber: 'OTHERLOT', location: 'OTHER.LOC', unitOfMeasure: 'LB' };
    const adjustment = new InventoryAdjustment(page);
    const work = multiple
      ? adjustment.addMany([{ requirement, quantity: '52.64' }, { requirement: second, quantity: '25' }])
      : adjustment.addQuantity(requirement, '52.64');
    if (scenario === 'row-error') await expect(work).rejects.toThrow('Invalid second lot');
    else await work;
    const state = await frame.evaluate(() => {
      const state = window as unknown as { documents: object[][]; okCount: number; applicationClosed: boolean; addCount: number; firstSubmit: { rows: object[]; visits: number[] }[] };
      return { documents: state.documents, okCount: state.okCount, closed: state.applicationClosed, addCount: state.addCount, firstSubmit: state.firstSubmit };
    });
    expect(state.addCount).toBe(1);
    if (scenario === 'row-error') {
      expect(state.okCount).toBe(0); expect(state.documents).toEqual([]);
      return;
    }
    expect(state.okCount).toBe(scenario === 'different-branches' ? 4 : 2);
    expect(state.closed).toBe(true);
    const firstSaved = {
      'Item Number': 'A11212R', Description: '', Quantity: '52.64', UM: 'TN', 'Unit Cost': '', Amount: '',
      Location: 'PKG.COMP    .', 'Lot Serial Number': '491181', branch: '1501', date: currentJdeDate(), gl: currentJdeDate(),
    };
    const secondSaved = { ...firstSaved, 'Item Number': second.itemNumber, Quantity: '25', UM: 'LB', Location: second.location, 'Lot Serial Number': second.lotNumber, branch: second.branchPlant };
    expect(state.documents).toEqual(scenario === 'batch' ? [[firstSaved, secondSaved]] : scenario === 'different-branches' ? [[firstSaved], [secondSaved]] : [[firstSaved]]);
    expect(state.firstSubmit.map(document => document.rows.length)).toEqual(scenario === 'batch' ? [2] : scenario === 'different-branches' ? [1, 1] : [1]);
    expect(state.firstSubmit.map(document => document.visits)).toEqual(scenario === 'batch' ? [[0, 1, 2]] : scenario === 'different-branches' ? [[0, 1], [0, 1]] : [[0, 1]]);
  });
}

for (const [batch, destination] of [[false, 'direct'], [true, 'direct'], [true, 'duplicates'], [false, 'location-inquiry'], [true, 'location-revisions'], [false, 'location-warning'], [false, 'location-error']] as const) {
test(`P4108 clears ${batch ? 'all lots in one visit' : 'one lot'} once via ${destination}`, async ({ page }) => {
  test.setTimeout(60_000);
  await page.route('http://jde.test/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
  await page.goto('http://jde.test/');
  await page.setContent('<button id="drop_mainmenu">Menu</button><label>Fast Path<input></label><iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe');
  if (!frame) throw new Error('Missing application frame');
  await frame.setContent(`
    <script>
      window.statusCode = 'H'; window.opened = 0; window.saves = 0; window.queries = [];
      window.locationSubmits = 0; window.locationSaves = 0; window.holdApplicationClosed = false;
      async function post() { await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' }); }
      function revisions() {
        document.body.innerHTML = '<div id="formHeading">Lot Revisions</div><label>Lot Status Code<input id="status"></label>' +
          '<button id="ok" aria-label="OK (Ctrl+Alt+O)">OK</button><button id="cancel" aria-label="Cancel (Ctrl+Alt+L)">Cancel</button>';
        document.getElementById('status').value = window.statusCode;
        document.getElementById('ok').onclick = async () => {
          window.statusCode = document.getElementById('status').value; window.saves++; await post();
          if (${destination === 'direct'}) inquiry(); else locationUpdate();
        };
        document.getElementById('cancel').onclick = inquiry;
      }
      function locationUpdate() {
        document.body.innerHTML = '<div id="formHeading" tabindex="-1">Location&nbsp;Lot&nbsp;Status&nbsp;Update</div>' +
          '<input name="0_9" value="491181" readonly><label>New Lot Status<input id="newStatus"></label>' +
          '<div id="jdeINYFE"></div><button id="ok" aria-label="OK (Ctrl+Alt+O)">OK</button>';
        let committed = false, attempts = 0;
        document.getElementById('newStatus').onblur = () => { committed = true; };
        document.getElementById('newStatus').focus();
        document.getElementById('ok').onclick = async () => {
          window.locationSubmits++; attempts++; await post();
          if (!committed || ${destination === 'location-error'}) {
            document.getElementById('jdeINYFE').textContent = 'This form has 1 Errors 0 Warnings Location update failed'; return;
          }
          if (${destination === 'location-warning'} && attempts === 1) {
            document.getElementById('jdeINYFE').textContent = 'This form has 0 Errors 1 Warnings Confirm location update'; return;
          }
          window.locationSaves++;
          if (${destination === 'location-revisions'}) revisions(); else inquiry();
        };
      }
      function inquiry() {
        document.body.innerHTML = '<div id="formHeading">Lot Master</div><input name="0_9" id="lot">' +
          '<label>Item Number<input id="item"></label><input name="0_7" id="branch">' +
          '<button id="find" aria-label="Find (Ctrl+Alt+I)">Find</button><div id="results"></div>' +
          '<button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button>';
        document.getElementById('find').onclick = async () => {
          window.queries.push({ lot: document.getElementById('lot').value, item: document.getElementById('item').value, branch: document.getElementById('branch').value });
          await post(); const link = document.createElement('a'); link.textContent = 'A11212R'; link.href = '#';
          link.onclick = async event => {
            event.preventDefault(); await post(); window.opened++;
            revisions();
          };
          document.getElementById('results').appendChild(link);
        };
        document.getElementById('close').onclick = () => { window.holdApplicationClosed = true; document.body.innerHTML = ''; };
      }
      window.addEventListener('DOMContentLoaded', inquiry);
    </script>
  `);
  const second = { ...requirement, lotNumber: 'OTHERLOT', branchPlant: '2501' };
  const removal = new LotHoldRemoval(page);
  if (destination === 'location-error') {
    await expect(removal.remove(requirement)).rejects.toThrow('Location update failed');
    expect(await frame.evaluate(() => ({
      submits: (window as unknown as { locationSubmits: number }).locationSubmits,
      saves: (window as unknown as { locationSaves: number }).locationSaves,
      closed: (window as unknown as { holdApplicationClosed: boolean }).holdApplicationClosed,
    }))).toEqual({ submits: 1, saves: 0, closed: false });
    return;
  }
  if (destination === 'duplicates') {
    await removal.removeMany([requirement, second, { ...requirement, location: 'OTHER.LOC' }, requirement]);
    // Reusing the same handler must also skip a completed lot on later calls.
    await removal.remove(requirement);
  }
  else if (batch) await removal.removeMany([requirement, second]);
  else await removal.remove(requirement);
  expect(await frame.evaluate(() => ({
    submits: (window as unknown as { locationSubmits: number }).locationSubmits,
    saves: (window as unknown as { locationSaves: number }).locationSaves,
    closed: (window as unknown as { holdApplicationClosed: boolean }).holdApplicationClosed,
  }))).toEqual({
    submits: destination === 'direct' ? 0 : destination === 'location-warning' ? 2 : batch ? 2 : 1,
    saves: destination === 'direct' ? 0 : batch ? 2 : 1, closed: true,
  });
  expect(await frame.evaluate(() => ({
    status: (window as unknown as { statusCode: string }).statusCode,
    opened: (window as unknown as { opened: number }).opened,
    saves: (window as unknown as { saves: number }).saves,
    queries: (window as unknown as { queries: object[] }).queries,
  }))).toEqual({ status: '', opened: batch ? 2 : 1, saves: batch ? 2 : 1, queries: [
    { lot: '491181', item: 'A11212R', branch: '1501' },
    ...(batch ? [{ lot: second.lotNumber, item: second.itemNumber, branch: second.branchPlant }] : []),
  ] });
});
}
