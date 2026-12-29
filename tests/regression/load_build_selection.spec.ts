// File role: Verifies simulated OTC workflow behavior in load_build_selection.spec.ts.

import { test, expect } from '@playwright/test';
import { LoadBuildPage } from '../../src/pages/otc/48/05_load_build';

test('selects the shipment returned by the order filter, excluding totals and header checkboxes', async ({ page }) => {
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe');
  if (!frame) throw new Error('Missing test application frame.');
  // Order 482436 does not appear in the grid. Only shipment 635565 does.
  await frame.setContent(`
    <label>OrderNumber<input value="482436"></label>
    <table>
      <tr id="hdrRow0_142">
        <td><input type="checkbox" aria-label="Select all fetched records"></td>
        <td class="JSGridHeaderCell" colindex="0">Shipment<br>Number</td>
      </tr>
      <tr id="G0_142_R0">
        <td><input type="checkbox" aria-label="Row:"></td>
        <td colindex="0">635565</td>
      </tr>
      <tr id="G0_142_R1">
        <td><input type="checkbox" aria-label="Row:"></td>
        <td colindex="0"></td><td>Σ</td>
      </tr>
    </table>
  `);

  const selected = await new LoadBuildPage(page).select_shipment_row('482436');
  await expect(selected).toBeChecked();
  await expect(frame.locator('#G0_142_R0 input')).toBeChecked();
  await expect(frame.locator('#G0_142_R1 input')).not.toBeChecked();
  await expect(frame.getByRole('checkbox', { name: 'Select all fetched records' })).not.toBeChecked();
});

test('waits for Work with Loads before clicking the shared Add button', async ({ page }) => {
  await page.route('http://jde.test/**', route => route.fulfill({
    status: 200, contentType: 'text/html', body: '<html></html>',
  }));
  await page.goto('http://jde.test/');
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe');
  if (!frame) throw new Error('Missing test application frame.');
  await frame.setContent(`
    <div id="formHeading">Work with Shipments</div>
    <a href="#" id="loadBuild">Load Build</a>
    <button aria-label="Add (Ctrl+Alt+A)" id="add">Add</button>
    <script>
      window.premature_add_clicks = 0;
      document.getElementById('add').onclick = () => window.premature_add_clicks++;
      document.getElementById('loadBuild').onclick = event => {
        event.preventDefault();
        setTimeout(() => {
          document.getElementById('formHeading').textContent = 'Work with Loads';
          const replacement = document.getElementById('add').cloneNode(true);
          document.getElementById('add').replaceWith(replacement);
          replacement.onclick = async () => {
            await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' });
            document.getElementById('formHeading').textContent = 'Load Header';
            const label = document.createElement('label');
            label.textContent = 'Vehicle Type';
            label.appendChild(document.createElement('input'));
            document.body.appendChild(label);
          };
        }, 250);
      };
    </script>
  `);

  await new LoadBuildPage(page).open_load_header();
  expect(await frame.evaluate(() => (window as unknown as { premature_add_clicks: number }).premature_add_clicks)).toBe(0);
  await expect(frame.getByRole('textbox', { name: 'Vehicle Type', exact: true })).toBeVisible();
  await expect(frame.locator('#formHeading')).toHaveText('Load Header');
});

for (const data_cell_attribute of ['', 'colindex="1"']) {
test(`selects editable load detail rows with ${data_cell_attribute || 'no colindex'} and returns the load number`, async ({ page }) => {
  await page.route('http://jde.test/**', route => route.fulfill({
    status: 200, contentType: 'text/html', body: '<html></html>',
  }));
  await page.goto('http://jde.test/');
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe');
  if (!frame) throw new Error('Missing test application frame.');
  await frame.setContent(`
    <div id="formHeading">Load Detail - Shipments</div>
    <label>Load Number<input value="851941" readonly onfocus="window.load_number_focused = true"></label>
    <table>
      <tr id="hdrRow0_20">
        <td><input id="selectAll0_20" type="checkbox" aria-label="Select all fetched records"></td>
        <td class="JSGridHeaderCell" colindex="1">Ship To<br>Name</td>
      </tr>
      <tr id="G0_20_R0">
        <td><input type="checkbox" name="grs0_20"></td><td ${data_cell_attribute}><input value="HELENA INDUSTRIES"></td>
      </tr>
      <tr id="G0_20_R1">
        <td><input type="checkbox" name="grs0_20"></td><td ${data_cell_attribute}><input value="SECOND DESTINATION"></td>
      </tr>
      <tr id="G0_20_R2">
        <td><input type="checkbox"></td><td ${data_cell_attribute}></td><td>Σ</td>
      </tr>
    </table>
    <button id="confirm" aria-label="OK (Ctrl+Alt+O)">OK</button>
    <script>
      window.confirmations = 0;
      document.getElementById('selectAll0_20').onchange = event => {
        event.target.setAttribute('aria-label', 'Unselect all fetched records');
        for (const id of ['G0_20_R0', 'G0_20_R1']) {
          document.querySelector('#' + id + ' input[type="checkbox"]').checked = event.target.checked;
        }
      };
      document.getElementById('confirm').onclick = async () => {
        window.confirmations++;
        await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' });
        document.getElementById('formHeading').textContent = 'Work with Loads';
      };
    </script>
  `);

  const load_number = await new LoadBuildPage(page).assign_load_shipments();
  expect(load_number).toBe('851941');
  expect(await frame.evaluate(() => (window as unknown as { load_number_focused: boolean }).load_number_focused)).toBe(true);
  await expect(frame.locator('#G0_20_R0 input[type="checkbox"]')).toBeChecked();
  await expect(frame.locator('#G0_20_R1 input[type="checkbox"]')).toBeChecked();
  await expect(frame.locator('#G0_20_R2 input[type="checkbox"]')).not.toBeChecked();
  expect(await frame.evaluate(() => (window as unknown as { confirmations: number }).confirmations)).toBe(1);
  await expect(frame.locator('#formHeading')).toHaveText('Work with Loads');
});
}
