// File role: Verifies simulated OTC workflow behavior in pick_confirm.spec.ts.

import { test, expect } from '@playwright/test';
import { PickConfirmPage } from '../../src/pages/otc/48/08_pick_confirm';

for (const scenario of ['three-batches', 'none', 'warning', 'save-error', 'find-error', 'delayed-forms', 'reset-filters', 'no-progress', 'partial-selection'] as const) {
  test(`Pick Confirm queries until no pending rows remain: ${scenario}`, async ({ page }) => {
    if (scenario === 'no-progress') test.setTimeout(60_000);
    await page.route('http://jde.test/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
    await page.goto('http://jde.test/');
    await page.setContent('<button id="drop_mainmenu">Menu</button><label>Fast Path<input></label><iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe')!;
    await frame.setContent(`
      <script>
        window.pending = ${scenario === 'none' ? '[]' : "['GROUP1', 'GROUP2', 'GROUP3']"};
        window.finds = []; window.selects = 0; window.submits = 0; window.closes = 0; window.saved = [];
        window.order = ''; window.order_type = ''; window.selected = ''; window.warning_shown = false;
        async function post() { await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' }); }
        function error(message) {
          document.getElementById('jdeINYFE').textContent = 'This form has 1 Errors 0 Warnings ' + message;
        }
        function results() {
          document.getElementById('rows').innerHTML = window.pending.map((group, index) =>
            '<tr id="G0_1_R' + index + '"><td><input type="checkbox"></td><td>482999</td><td>S1</td><td>' + group + '</td></tr>').join('') +
            '<tr id="G0_1_R99"><td>GRAND TOTAL</td></tr>';
          document.getElementById('empty').textContent = window.pending.length ? '' : 'No records found';
          for (const row of document.querySelectorAll('#rows tr:not([id$="R99"])')) {
            row.onclick = () => window.selected = row.lastElementChild.textContent;
          }
        }
        function inquiry() {
          document.body.innerHTML = '<div id="formHeading">Work With Pick Confirmation</div>' +
            '<label>Order Number<input id="order" value="' + window.order + '"></label>' +
            '<label>Order Type<input id="type" value="' + window.order_type + '"></label>' +
            '<button id="find" aria-label="Find (Ctrl+Alt+I)">Find</button>' +
            '<button id="select" aria-label="Select (Ctrl+Alt+S)">Select</button>' +
            '<button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button>' +
            '<input type="checkbox" aria-label="Select all fetched records">' +
            '<table><tr id="hdrRow0_1"><th>Order Number</th></tr><tbody id="rows"></tbody></table>' +
            '<div id="empty"></div><div id="jdeINYFE"></div>';
          document.getElementById('find').onclick = async () => {
            window.order = document.getElementById('order').value;
            window.order_type = document.getElementById('type').value;
            window.finds.push({ order: window.order, type: window.order_type });
            await post();
            if (${scenario === 'find-error'}) { error('Pick inquiry failed'); return; }
            if (${scenario === 'delayed-forms'}) await new Promise(resolve => setTimeout(resolve, 350));
            results();
          };
          document.getElementById('select').onclick = async () => {
            window.selects++;
            if (!window.selected) throw new Error('A pending group must be activated before Select');
            await post();
            if (${scenario === 'delayed-forms'}) await new Promise(resolve => setTimeout(resolve, 350));
            confirmation();
          };
          document.getElementById('close').onclick = () => { window.closes++; document.body.innerHTML = ''; };
        }
        function confirmation() {
          document.body.innerHTML = '<div id="formHeading">Pick Confirmation</div>' +
            '<input id="all" type="checkbox" aria-label="Select all fetched records">' +
            '<table><tr id="G0_1_R0"><td><input class="line" type="checkbox"></td><td>Line 1</td></tr>' +
            '<tr id="G0_1_R1"><td><input class="line" type="checkbox"></td><td>Line 2</td></tr></table>' +
            '<button id="ok" aria-label="OK (Ctrl+Alt+O)">OK</button><div id="jdeINYFE"></div>';
          document.getElementById('all').onchange = event => {
            // Real JDE changes the checkbox's accessible name after selection.
            event.target.setAttribute('aria-label', event.target.checked ? 'Clear all fetched records' : 'Select all fetched records');
            for (const line of document.querySelectorAll('.line')) line.checked = event.target.checked;
            if (${scenario === 'partial-selection'}) document.querySelector('.line').checked = false;
          };
          document.getElementById('ok').onclick = async () => {
            window.submits++;
            if ([...document.querySelectorAll('.line')].some(line => !line.checked)) throw new Error('Every pick line must be selected');
            await post();
            if (${scenario === 'save-error'}) { error('Pick save failed'); return; }
            if (${scenario === 'warning'} && !window.warning_shown) {
              window.warning_shown = true;
              document.getElementById('jdeINYFE').textContent = 'This form has 0 Errors 1 Warnings Confirm pick date';
              return;
            }
            window.saved.push(window.selected);
            if (${scenario !== 'no-progress'}) window.pending = window.pending.filter(group => group !== window.selected);
            window.selected = '';
            if (${scenario === 'reset-filters'}) { window.order = ''; window.order_type = ''; }
            if (${scenario === 'delayed-forms'}) await new Promise(resolve => setTimeout(resolve, 350));
            inquiry();
          };
        }
        window.addEventListener('DOMContentLoaded', inquiry);
      </script>
    `);
    const pick_confirm = new PickConfirmPage(page);
    const action = pick_confirm.confirm('482999', undefined, scenario !== 'none');
    const error = scenario === 'find-error' ? 'Pick inquiry failed' : scenario === 'save-error' ? 'Pick save failed'
      : scenario === 'no-progress' ? 'no fresh inquiry result' : scenario === 'partial-selection' ? 'Verify every fetched pick line is selected before OK' : '';
    if (error) await expect(action).rejects.toThrow(error);
    else await expect(action).resolves.toEqual({
      order_number: '482999', order_type: 'S1', confirmation_batches: scenario === 'none' ? 0 : 3, all_picks_confirmed: true,
    });
    const state = await frame.evaluate(() => ({
      finds: (window as unknown as { finds: { order: string; type: string }[] }).finds,
      selects: (window as unknown as { selects: number }).selects,
      submits: (window as unknown as { submits: number }).submits,
      closes: (window as unknown as { closes: number }).closes,
      saved: (window as unknown as { saved: string[] }).saved,
    }));
    const stopped = scenario.endsWith('error') || scenario === 'partial-selection';
    const confirmed = scenario === 'none' || stopped ? 0 : scenario === 'no-progress' ? 1 : 3;
    expect(state.finds).toEqual(Array.from({ length: scenario === 'none' || stopped ? 1 : confirmed + 1 },
      () => ({ order: '482999', type: 'S1' })));
    expect(state.selects).toBe(scenario === 'none' || scenario === 'find-error' ? 0 : stopped ? 1 : confirmed);
    expect(state.submits).toBe(scenario === 'partial-selection' ? 0 : state.selects + (scenario === 'warning' ? 1 : 0));
    expect(state.saved).toHaveLength(confirmed);
    expect(state.closes).toBe(error || scenario === 'none' ? 0 : 1);
    await expect(page.getByRole('textbox', { name: 'Fast Path' })).toHaveValue('P4205 ODC0002');
    if (scenario === 'none') {
      // Reuse the existing inquiry, replacing both filters without another Fast Path.
      await page.getByRole('textbox', { name: 'Fast Path' }).fill('');
      await expect(pick_confirm.confirm('483000', 'S2')).resolves.toMatchObject({
        order_number: '483000', order_type: 'S2', confirmation_batches: 0,
      });
      expect(await frame.evaluate(() => (window as any).finds)).toEqual([
        { order: '482999', type: 'S1' }, { order: '483000', type: 'S2' },
      ]);
      expect(await frame.evaluate(() => (window as any).closes)).toBe(1);
      await expect(page.getByRole('textbox', { name: 'Fast Path' })).toHaveValue('');
    }
  });
}

test('rejects missing or nonnumeric order identifiers before opening JDE', async ({ page }) => {
  await expect(new PickConfirmPage(page).confirm('')).rejects.toThrow('current numeric order number');
  await expect(new PickConfirmPage(page).confirm('invalid')).rejects.toThrow('current numeric order number');
});
