import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import * as XLSX from 'xlsx';
import { TrailerSealPage } from '../../src/pages/OTC/48/07_TRAILER_SEAL';
import { readTrailerSealInput } from '../../src/utils/excelReader';

function writeOthers(file: string, rows: Record<string, string>[]) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), 'Others');
  mkdirSync(dirname(file), { recursive: true });
  XLSX.writeFile(book, file);
}

test('reads VehicleID and SealNumber from the selected Others row and preserves leading zeros', async ({}, testInfo) => {
  const file = testInfo.outputPath('others.xlsx');
  writeOthers(file, [
    { TestNo: '1', VehicleID: 'OTHER', SealNumber: 'OTHER-SEAL' },
    { TestNo: '2', VehicleID: ' TRAILER02 ', SealNumber: '000123' },
  ]);
  expect(readTrailerSealInput('2', file)).toEqual({ trailerId: 'TRAILER02', sealNumber: '000123' });
});

for (const field of ['VehicleID', 'SealNumber']) {
  test(`rejects a blank Others.${field} without a recorded-value fallback`, async ({}, testInfo) => {
    const file = testInfo.outputPath('others.xlsx');
    writeOthers(file, [{ TestNo: '1', VehicleID: 'TRAILER02', SealNumber: 'SEAL02', [field]: ' ' }]);
    expect(() => readTrailerSealInput('1', file)).toThrow(`Others / TestNo 1: ${field} is required.`);
  });
}

test('rejects duplicate Others rows for trailer/seal data', async ({}, testInfo) => {
  const file = testInfo.outputPath('others.xlsx');
  const row = { TestNo: '1', VehicleID: 'TRAILER02', SealNumber: 'SEAL02' };
  writeOthers(file, [row, row]);
  expect(() => readTrailerSealInput('1', file)).toThrow('exactly one Others row');
});

for (const outcome of ['blank-entry', 'inquiry', 'inquiry-qbe', 'home', 'error', 'delayed-entry', 'navigation', 'read-error']) {
  const rejectSave = outcome === 'error';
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
        window.okCount = 0; window.closeCount = 0; window.saved = null; window.addCount = 0; window.inquiryEdits = 0;
        for (const input of document.querySelectorAll('input')) input.oninput = () => window.inquiryEdits++;
        function closeApp() { window.closeCount++; document.body.innerHTML = ''; }
        async function post() { await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' }); }
        document.getElementById('add').onclick = async () => {
          window.addCount++;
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
          window.sealCommitted = false;
          document.getElementById('seal').onblur = () => window.sealCommitted = true;
          document.getElementById('ok').onclick = async () => {
            window.okCount++;
            if (!window.sealCommitted) throw new Error('Seal must be committed before OK');
            window.saved = {
              loadNumber: document.getElementById('load').value,
              trailerId: document.getElementById('trailer').value,
              sealNumber: document.getElementById('seal').value,
            };
            await post();
            if (${rejectSave}) {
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
              document.getElementById('close').onclick = closeApp;
            } else if (${outcome === 'inquiry'}) {
              document.body.innerHTML = '<div id="formHeading">Trailer/Seal Inquiry</div>' +
                '<button aria-label="Add (Ctrl+Alt+A)">Add</button>' +
                '<button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button>';
              document.getElementById('close').onclick = closeApp;
            } else {
              for (const id of ['load', 'trailer', 'seal']) document.getElementById(id).value = '';
            }
          };
          document.getElementById('close').onclick = closeApp;
        };
      </script>
    `);
    let interruptedReads = 0;
    if (outcome === 'navigation' || outcome === 'read-error') {
      const originalFrames = page.frames.bind(page);
      page.frames = () => originalFrames().map(candidate => candidate !== frame ? candidate : new Proxy(candidate, {
        get(target, property) {
          if (property === 'locator') return (...args: Parameters<typeof target.locator>) => {
            const locator = target.locator(...args);
            if (args[0] !== '#formHeading') return locator;
            return new Proxy(locator, {
              get(inner, method) {
                if (method === 'allTextContents') return async () => {
                  if (!interruptedReads && await frame.evaluate(() => (window as any).okCount === 1)) {
                    interruptedReads++;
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
    const action = new TrailerSealPage(page).add('851948', { trailerId: 'TRAILER_2', sealNumber: 'SEAL02' });
    if (outcome === 'read-error') {
      await expect(action).rejects.toThrow('Unexpected trailer title script failure');
    } else if (rejectSave) {
      await expect(action).rejects.toThrow('1 error(s); aborting');
    } else {
      await expect(action).resolves.toEqual({
        loadNumber: '851948', trailerId: 'TRAILER_2', sealNumber: 'SEAL02', saveSubmitted: true,
      });
      await expect(frame.getByRole('textbox', { name: 'Trailer ID', exact: true })).toHaveCount(0);
    }
    expect(await frame.evaluate(() => ({
      saved: (window as unknown as { saved: object }).saved,
      okCount: (window as unknown as { okCount: number }).okCount,
      closeCount: (window as unknown as { closeCount: number }).closeCount,
      addCount: (window as unknown as { addCount: number }).addCount,
      inquiryEdits: (window as unknown as { inquiryEdits: number }).inquiryEdits,
    }))).toEqual({
      saved: { loadNumber: '851948', trailerId: 'TRAILER_2', sealNumber: 'SEAL02' },
      okCount: 1, closeCount: ['blank-entry', 'inquiry', 'inquiry-qbe', 'delayed-entry', 'navigation'].includes(outcome) ? 1 : 0,
      addCount: 1, inquiryEdits: 0,
    });
    if (outcome === 'navigation' || outcome === 'read-error') expect(interruptedReads).toBe(1);
    await expect(page.getByRole('textbox', { name: 'Fast Path' })).toHaveValue('P5549380 ODC0001');
  });
}
