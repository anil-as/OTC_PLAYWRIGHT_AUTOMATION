// File role: Verifies simulated OTC workflow behavior in trailer_seal.spec.ts.

import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import * as XLSX from 'xlsx';
import { TrailerSealPage } from '../../src/pages/otc/48/07_trailer_seal';
import { read_trailer_seal_input } from '../../src/utils/excel_reader';

function write_others(file: string, rows: Record<string, string>[]) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), 'Others');
  mkdirSync(dirname(file), { recursive: true });
  XLSX.writeFile(book, file);
}

test('reads VehicleID and SealNumber from the selected Others row and preserves leading zeros', async ({}, test_info) => {
  const file = test_info.outputPath('others.xlsx');
  write_others(file, [
    { TestNo: '1', VehicleID: 'OTHER', SealNumber: 'OTHER-SEAL' },
    { TestNo: '2', VehicleID: ' TRAILER02 ', SealNumber: '000123' },
  ]);
  expect(read_trailer_seal_input('2', file)).toEqual({ trailer_id: 'TRAILER02', seal_number: '000123' });
});

for (const field of ['VehicleID', 'SealNumber']) {
  test(`rejects a blank Others.${field} without a recorded-value fallback`, async ({}, test_info) => {
    const file = test_info.outputPath('others.xlsx');
    write_others(file, [{ TestNo: '1', VehicleID: 'TRAILER02', SealNumber: 'SEAL02', [field]: ' ' }]);
    expect(() => read_trailer_seal_input('1', file)).toThrow(`Others / TestNo 1: ${field} is required.`);
  });
}

test('rejects duplicate Others rows for trailer/seal data', async ({}, test_info) => {
  const file = test_info.outputPath('others.xlsx');
  const row = { TestNo: '1', VehicleID: 'TRAILER02', SealNumber: 'SEAL02' };
  write_others(file, [row, row]);
  expect(() => read_trailer_seal_input('1', file)).toThrow('exactly one Others row');
});

for (const outcome of ['blank-entry', 'inquiry', 'inquiry-qbe', 'home', 'error', 'delayed-entry', 'navigation', 'read-error']) {
  const reject_save = outcome === 'error';
  test(`trailer/seal handles post-save outcome: ${outcome}`, async ({ page }) => {
    await page.route('http://jde.test/**', route => route.fulfill({
      status: 200, contentType: 'text/html', body: '<html></html>',
    }));
    await page.goto('http://jde.test/');
    await page.setContent(`
      <button id="drop_mainmenu">Menu</button><label>Fast Path<input></label>
      <iframe name="e1menuAppIframe"></iframe>
    `);
    const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe');
    if (!frame) throw new Error('Missing test application frame.');
    await frame.setContent(`
      <div id="formHeading">Work With Seals</div>
      <label>Load Number<input name="0_32" value="*"></label>
      <label>Trailer ID<input name="0_45" value="*"></label>
      <label>Load Number<input name="qbe0_1.5"></label>
      <label>Trailer ID<input name="qbe0_1.2"></label>
      <button id="add" aria-label="Add (Ctrl+Alt+A)">Add</button>
      <script>
        window.ok_count = 0; window.close_count = 0; window.saved = null; window.add_count = 0; window.inquiry_edits = 0;
        for (const input of document.querySelectorAll('input')) input.oninput = () => window.inquiry_edits++;
        function close_app() { window.close_count++; document.body.innerHTML = ''; }
        async function post() { await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' }); }
        document.getElementById('add').onclick = async () => {
          window.add_count++;
          await post();
          // The response arrives while the inquiry's identically named fields
          // remain visible. No spinner announces the delayed form replacement.
          if (${outcome === 'delayed-entry'}) await new Promise(resolve => setTimeout(resolve, 1200));
          document.body.innerHTML = '<div id="formHeading">Seals&nbsp;Revision</div>' +
            '<label>Load Number<input id="load"></label>' +
            '<label>Trailer ID<input id="trailer"></label>' +
            '<input class="JSTextfield" id="seal">' +
            '<button id="ok" aria-label="OK (Ctrl+Alt+O)">OK</button>' +
            '<button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button>';
          window.seal_committed = false;
          document.getElementById('seal').onblur = () => window.seal_committed = true;
          document.getElementById('ok').onclick = async () => {
            window.ok_count++;
            if (!window.seal_committed) throw new Error('Seal must be committed before OK');
            window.saved = {
              load_number: document.getElementById('load').value,
              trailer_id: document.getElementById('trailer').value,
              seal_number: document.getElementById('seal').value,
            };
            await post();
            if (${reject_save}) {
              const panel = document.createElement('div'); panel.id = 'jdeINYFE';
              panel.textContent = 'This form has 1 Errors 0 Warnings Invalid seal';
              document.body.appendChild(panel);
            } else if (${outcome === 'home'}) {
              document.body.innerHTML = '';
            } else if (${outcome === 'inquiry-qbe'}) {
              // Real Work With Seals exposes both header and grid query fields,
              // and can return without an Add button during the transition.
              document.body.innerHTML = '<div id="formHeading">Work With Seals</div>' +
                '<label>Load Number<input name="0_32" value="*"></label>' +
                '<label>Load Number<input name="qbe0_1.5"></label>' +
                '<label>Trailer ID<input name="0_33" value="*"></label>' +
                '<label>Trailer ID<input name="qbe0_1.6"></label>' +
                '<button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button>';
              document.getElementById('close').onclick = close_app;
            } else if (${outcome === 'inquiry'}) {
              document.body.innerHTML = '<div id="formHeading">Trailer/Seal Inquiry</div>' +
                '<button aria-label="Add (Ctrl+Alt+A)">Add</button>' +
                '<button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button>';
              document.getElementById('close').onclick = close_app;
            } else {
              for (const id of ['load', 'trailer', 'seal']) document.getElementById(id).value = '';
            }
          };
          document.getElementById('close').onclick = close_app;
        };
      </script>
    `);
    let interrupted_reads = 0;
    if (outcome === 'navigation' || outcome === 'read-error') {
      const original_frames = page.frames.bind(page);
      page.frames = () => original_frames().map(candidate => candidate !== frame ? candidate : new Proxy(candidate, {
        get(target, property) {
          if (property === 'locator') return (...args: Parameters<typeof target.locator>) => {
            const locator = target.locator(...args);
            if (args[0] !== '#formHeading') return locator;
            return new Proxy(locator, {
              get(inner, method) {
                if (method === 'allTextContents') return async () => {
                  if (!interrupted_reads && await frame.evaluate(() => (window as any).ok_count === 1)) {
                    interrupted_reads++;
                    throw new Error(outcome === 'navigation'
                      ? 'locator.allTextContents: Execution context was destroyed, most likely because of a navigation'
                      : 'Unexpected trailer title script failure');
                  }
                  return inner.allTextContents();
                };
                const value = Reflect.get(inner, method, inner);
                return typeof value === 'function' ? value.bind(inner) : value;
              },
            });
          };
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      }));
    }
    const action = new TrailerSealPage(page).add('851948', { trailer_id: 'TRAILER_2', seal_number: 'SEAL02' });
    if (outcome === 'read-error') {
      await expect(action).rejects.toThrow('Unexpected trailer title script failure');
    } else if (reject_save) {
      await expect(action).rejects.toThrow('1 error(s); aborting');
    } else {
      await expect(action).resolves.toEqual({
        load_number: '851948', trailer_id: 'TRAILER_2', seal_number: 'SEAL02', save_submitted: true,
      });
      await expect(frame.getByRole('textbox', { name: 'Trailer ID', exact: true })).toHaveCount(0);
    }
    expect(await frame.evaluate(() => ({
      saved: (window as unknown as { saved: object }).saved,
      ok_count: (window as unknown as { ok_count: number }).ok_count,
      close_count: (window as unknown as { close_count: number }).close_count,
      add_count: (window as unknown as { add_count: number }).add_count,
      inquiry_edits: (window as unknown as { inquiry_edits: number }).inquiry_edits,
    }))).toEqual({
      saved: { load_number: '851948', trailer_id: 'TRAILER_2', seal_number: 'SEAL02' },
      ok_count: 1, close_count: ['blank-entry', 'inquiry', 'inquiry-qbe', 'delayed-entry', 'navigation'].includes(outcome) ? 1 : 0,
      add_count: 1, inquiry_edits: 0,
    });
    if (outcome === 'navigation' || outcome === 'read-error') expect(interrupted_reads).toBe(1);
    await expect(page.getByRole('textbox', { name: 'Fast Path' })).toHaveValue('P5549380 ODC0001');
  });
}
