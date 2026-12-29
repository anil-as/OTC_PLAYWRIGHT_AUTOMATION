// File role: Verifies simulated OTC workflow behavior in approve_load.spec.ts.

import { test, expect } from '@playwright/test';
import { ApproveLoadPage } from '../../src/pages/otc/48/06_approve_load';

test('tenders, accepts and submits approval once for the returned load in the same session', async ({ page }) => {
  await page.route('http://jde.test/**', route => route.fulfill({
    status: 200, contentType: 'text/html', body: '<html></html>',
  }));
  await page.goto('http://jde.test/');
  await page.setContent(`
    <button id="drop_mainmenu">Menu</button>
    <label>Fast Path<input></label>
    <iframe name="e1menuAppIframe"></iframe>
  `);
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe');
  if (!frame) throw new Error('Missing test application frame.');
  await frame.setContent(`
    <script>
      window.actions = [];
      window.queries = [];
      window.current_load = '';
      window.accepted_date = '';
      async function post() { await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' }); }
      function inquiry() {
        document.body.innerHTML = '<div id="formHeading">Work with Loads</div>' +
          '<label>Load Number<input id="header_filter" name="0_32" value="untouched"></label>' +
          '<label>Load Number<input id="filter" name="qbe0_1.5"></label>' +
          '<table><tr id="hdrRow0_1"><td class="JSGridHeaderCell">Load<br>Number</td></tr></table>' +
          '<input type="checkbox" id="selectAll0_1" aria-label="Select all fetched records">' +
          '<div id="records"></div><a href="#" id="row">Row</a>' +
          '<a href="#" id="HE0_156hc_Row_Exit-HE0_181-Show">Load actions</a>' +
          '<a href="#" id="tender">ODC Tender Load</a>' +
          '<a href="#" id="accept">ODC Accept Tender</a>' +
          '<a href="#" id="approve">Approve Load</a>' +
          '<button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button>';
        const filter = document.getElementById('filter');
        filter.value = window.current_load;
        filter.onkeydown = async event => {
          if (event.key !== 'Enter') return;
          if (document.getElementById('header_filter').value !== 'untouched') throw new Error('Approval must filter the grid QBE');
          window.current_load = filter.value;
          window.queries.push(filter.value);
          await post();
          document.getElementById('records').innerHTML = '<input type="checkbox" name="grs0_1">';
        };
        document.getElementById('selectAll0_1').onchange = event => {
          document.querySelector('input[name="grs0_1"]').checked = event.target.checked;
          event.target.setAttribute('aria-label', 'Unselect all fetched records');
        };
        document.getElementById('row').onclick = event => event.preventDefault();
        document.getElementById('HE0_156hc_Row_Exit-HE0_181-Show').onclick = event => event.preventDefault();
        function require_selection() {
          if (!document.querySelector('input[name="grs0_1"]').checked) throw new Error('Load must be selected');
        }
        document.getElementById('tender').onclick = event => {
          event.preventDefault(); require_selection(); confirmation(false);
        };
        document.getElementById('accept').onclick = event => {
          event.preventDefault(); require_selection(); confirmation(true);
        };
        document.getElementById('approve').onclick = async event => {
          event.preventDefault(); require_selection();
          window.actions.push('approve'); await post(); inquiry();
        };
        document.getElementById('close').onclick = () => {
          window.actions.push('close'); document.body.innerHTML = '';
        };
      }
      function confirmation(accepting) {
        document.body.innerHTML = '<div id="formHeading">Load Confirmation</div>' +
          (accepting ? '<label>Date Accepted<input id="date"></label>' : '') +
          '<button id="ok" aria-label="OK (Ctrl+Alt+O)">OK</button>';
        document.getElementById('ok').onclick = async () => {
          if (accepting) window.accepted_date = document.getElementById('date').value;
          window.actions.push(accepting ? 'accept' : 'tender');
          await post(); inquiry();
        };
      }
      window.addEventListener('DOMContentLoaded', inquiry);
    </script>
  `);

  const approval = new ApproveLoadPage(page);
  const result = await approval.approve('851946', '12/08/2026');
  expect(result).toEqual({ load_number: '851946', date_accepted: '12/08/2026', approval_submitted: true });
  expect(await frame.evaluate(() => ({
    actions: (window as unknown as { actions: string[] }).actions,
    queries: (window as unknown as { queries: string[] }).queries,
    accepted_date: (window as unknown as { accepted_date: string }).accepted_date,
  }))).toEqual({
    actions: ['tender', 'accept', 'approve', 'close'],
    queries: ['851946', '851946', '851946'], accepted_date: '12/08/2026',
  });
  await expect(page.getByRole('textbox', { name: 'Fast Path' })).toHaveValue('P4960 ODC0012');
  await expect(approval.submit_approval()).rejects.toThrow('once only');
});

test('rejects an impossible Date Accepted before any JDE action', async ({ page }) => {
  await expect(new ApproveLoadPage(page).approve('851946', '02/30/2026')).rejects.toThrow('valid calendar date');
});
