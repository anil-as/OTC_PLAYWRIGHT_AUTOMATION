// File role: Verifies simulated OTC workflow behavior in lot_inventory_actions.spec.ts.

import { test, expect } from '@playwright/test';
import { InventoryAdjustment } from '../../src/utils/inventory_adjustment';
import { LotHoldRemoval } from '../../src/utils/lot_hold_removal';
import { current_jde_date } from '../../src/utils/dates';

const requirement = { item_number: 'A11212R', branch_plant: '1501', location: 'PKG.COMP    .', lot_number: '491181', unit_of_measure: 'TN', quantity_required: '75' };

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
        window.ok_count = 0; window.documents = []; window.application_closed = false; window.add_count = 0;
        window.rows = [{}]; window.active_row = -1; window.committed = new Set(); window.row_visits = []; window.first_submit = [];
        let entry_ok_count = 0;
        async function post() { await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' }); }
        function row_html(row, index) {
          return '<tr id="G0_1_R' + index + '">' + names.map((name, position) => {
            const editable = position >= 2 && !name.startsWith('Country of Origin');
            return '<td colindex="' + (position + 50) + '">' + (editable && window.active_row === index
              ? '<div><input class="JSTextfield" data-row="' + index + '" data-field="' + name + '" value="' + (row[name] || '') + '"></div>'
              : (row[name] || '')) + '</td>';
          }).join('') + '</tr>';
        }
        function render_rows() {
          document.getElementById('rows').innerHTML = window.rows.map(row_html).join('');
        }
        function warning() {
          document.getElementById('jdeINYFE').textContent = 'This form has 0 Errors 1 Warnings New lot confirmation';
        }
        document.addEventListener('click', event => {
          const cell = event.target.closest('td[colindex]');
          const row = cell && cell.closest('tr[id^="G0_1_R"]');
          if (!row) return;
          const index = Number(row.id.split('_R')[1]);
          if (window.active_row === index) return;
          if (window.active_row >= 0 && window.rows[window.active_row]['Item Number']) window.committed.add(window.active_row);
          window.active_row = index; window.row_visits.push(index); render_rows();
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
            window.rows.push({}); document.getElementById('rows').insertAdjacentHTML('beforeend', row_html({}, next));
          }
          if (${scenario !== 'after-submit'}) warning();
        });
        function inquiry() {
          document.body.innerHTML = '<div id="formHeading">Work With Adjustments</div>' +
            '<button aria-label="Add (Ctrl+Alt+A)">Add</button><button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button>';
          document.getElementById('close').onclick = () => { window.application_closed = true; document.body.innerHTML = ''; };
        }
        document.getElementById('add').onclick = async () => {
          window.add_count++; await post(); document.body.innerHTML = ${JSON.stringify(entry)}; render_rows();
          document.getElementById('ok').onclick = async () => {
            window.ok_count++; entry_ok_count++; await post();
            const populated = window.rows.map((row, index) => ({ row, index })).filter(entry => entry.row['Item Number']);
            if (populated.some(entry => !window.committed.has(entry.index))) {
              document.getElementById('jdeINYFE').textContent = 'This form has 1 Errors 0 Warnings Click the next row before OK';
              return;
            }
            if (entry_ok_count === 1) {
              window.first_submit.push({ rows: populated.map(entry => ({ ...entry.row })), visits: [...window.row_visits] });
              warning(); return;
            }
            const branch = document.getElementById('branch').value;
            const date = document.getElementById('date').value, gl = document.getElementById('gl').value;
            window.documents.push(populated.map(entry => Object.fromEntries([
              ...names.filter(name => name !== 'Select' && name !== 'Icon' && !name.startsWith('Country of Origin')).map(name => [name, entry.row[name] || '']),
              ['branch', branch], ['date', date], ['gl', gl],
            ])));
            // Saving removes every editor. The next document must explicitly activate a row.
            window.rows = [{}]; window.active_row = -1; window.committed.clear(); window.row_visits = []; entry_ok_count = 0;
            document.getElementById('jdeINYFE').textContent = ''; render_rows();
          };
          document.getElementById('cancel').onclick = inquiry;
        };
      </script>
    `);
    const multiple = ['batch', 'different-branches', 'row-error'].includes(scenario);
    const second = { ...requirement, item_number: 'SECOND', branch_plant: scenario === 'different-branches' ? '2501' : '1501', lot_number: 'OTHERLOT', location: 'OTHER.LOC', unit_of_measure: 'LB' };
    const adjustment = new InventoryAdjustment(page);
    const work = multiple
      ? adjustment.add_many([{ requirement, quantity: '52.64' }, { requirement: second, quantity: '25' }])
      : adjustment.add_quantity(requirement, '52.64');
    if (scenario === 'row-error') await expect(work).rejects.toThrow('Invalid second lot');
    else await work;
    const state = await frame.evaluate(() => {
      const state = window as unknown as { documents: object[][]; ok_count: number; application_closed: boolean; add_count: number; first_submit: { rows: object[]; visits: number[] }[] };
      return { documents: state.documents, ok_count: state.ok_count, closed: state.application_closed, add_count: state.add_count, first_submit: state.first_submit };
    });
    expect(state.add_count).toBe(1);
    if (scenario === 'row-error') {
      expect(state.ok_count).toBe(0); expect(state.documents).toEqual([]);
      return;
    }
    expect(state.ok_count).toBe(scenario === 'different-branches' ? 4 : 2);
    expect(state.closed).toBe(true);
    const first_saved = {
      'Item Number': 'A11212R', Description: '', Quantity: '52.64', UM: 'TN', 'Unit Cost': '', Amount: '',
      Location: 'PKG.COMP    .', 'Lot Serial Number': '491181', branch: '1501', date: current_jde_date(), gl: current_jde_date(),
    };
    const second_saved = { ...first_saved, 'Item Number': second.item_number, Quantity: '25', UM: 'LB', Location: second.location, 'Lot Serial Number': second.lot_number, branch: second.branch_plant };
    expect(state.documents).toEqual(scenario === 'batch' ? [[first_saved, second_saved]] : scenario === 'different-branches' ? [[first_saved], [second_saved]] : [[first_saved]]);
    expect(state.first_submit.map(document => document.rows.length)).toEqual(scenario === 'batch' ? [2] : scenario === 'different-branches' ? [1, 1] : [1]);
    expect(state.first_submit.map(document => document.visits)).toEqual(scenario === 'batch' ? [[0, 1, 2]] : scenario === 'different-branches' ? [[0, 1], [0, 1]] : [[0, 1]]);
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
      window.status_code = 'H'; window.opened = 0; window.saves = 0; window.queries = [];
      window.location_submits = 0; window.location_saves = 0; window.hold_application_closed = false;
      async function post() { await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' }); }
      function revisions() {
        document.body.innerHTML = '<div id="formHeading">Lot Revisions</div><label>Lot Status Code<input id="status"></label>' +
          '<button id="ok" aria-label="OK (Ctrl+Alt+O)">OK</button><button id="cancel" aria-label="Cancel (Ctrl+Alt+L)">Cancel</button>';
        document.getElementById('status').value = window.status_code;
        document.getElementById('ok').onclick = async () => {
          window.status_code = document.getElementById('status').value; window.saves++; await post();
          if (${destination === 'direct'}) inquiry(); else location_update();
        };
        document.getElementById('cancel').onclick = inquiry;
      }
      function location_update() {
        document.body.innerHTML = '<div id="formHeading" tabindex="-1">Location&nbsp;Lot&nbsp;Status&nbsp;Update</div>' +
          '<input name="0_9" value="491181" readonly><label>New Lot Status<input id="newStatus"></label>' +
          '<div id="jdeINYFE"></div><button id="ok" aria-label="OK (Ctrl+Alt+O)">OK</button>';
        let committed = false, attempts = 0;
        document.getElementById('newStatus').onblur = () => { committed = true; };
        document.getElementById('newStatus').focus();
        document.getElementById('ok').onclick = async () => {
          window.location_submits++; attempts++; await post();
          if (!committed || ${destination === 'location-error'}) {
            document.getElementById('jdeINYFE').textContent = 'This form has 1 Errors 0 Warnings Location update failed'; return;
          }
          if (${destination === 'location-warning'} && attempts === 1) {
            document.getElementById('jdeINYFE').textContent = 'This form has 0 Errors 1 Warnings Confirm location update'; return;
          }
          window.location_saves++;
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
        document.getElementById('close').onclick = () => { window.hold_application_closed = true; document.body.innerHTML = ''; };
      }
      window.addEventListener('DOMContentLoaded', inquiry);
    </script>
  `);
  const second = { ...requirement, lot_number: 'OTHERLOT', branch_plant: '2501' };
  const removal = new LotHoldRemoval(page);
  if (destination === 'location-error') {
    await expect(removal.remove(requirement)).rejects.toThrow('Location update failed');
    expect(await frame.evaluate(() => ({
      submits: (window as unknown as { location_submits: number }).location_submits,
      saves: (window as unknown as { location_saves: number }).location_saves,
      closed: (window as unknown as { hold_application_closed: boolean }).hold_application_closed,
    }))).toEqual({ submits: 1, saves: 0, closed: false });
    return;
  }
  if (destination === 'duplicates') {
    await removal.remove_many([requirement, second, { ...requirement, location: 'OTHER.LOC' }, requirement]);
    // Reusing the same handler must also skip a completed lot on later calls.
    await removal.remove(requirement);
  }
  else if (batch) await removal.remove_many([requirement, second]);
  else await removal.remove(requirement);
  expect(await frame.evaluate(() => ({
    submits: (window as unknown as { location_submits: number }).location_submits,
    saves: (window as unknown as { location_saves: number }).location_saves,
    closed: (window as unknown as { hold_application_closed: boolean }).hold_application_closed,
  }))).toEqual({
    submits: destination === 'direct' ? 0 : destination === 'location-warning' ? 2 : batch ? 2 : 1,
    saves: destination === 'direct' ? 0 : batch ? 2 : 1, closed: true,
  });
  expect(await frame.evaluate(() => ({
    status: (window as unknown as { status_code: string }).status_code,
    opened: (window as unknown as { opened: number }).opened,
    saves: (window as unknown as { saves: number }).saves,
    queries: (window as unknown as { queries: object[] }).queries,
  }))).toEqual({ status: '', opened: batch ? 2 : 1, saves: batch ? 2 : 1, queries: [
    { lot: '491181', item: 'A11212R', branch: '1501' },
    ...(batch ? [{ lot: second.lot_number, item: second.item_number, branch: second.branch_plant }] : []),
  ] });
});
}
