import { test, expect, type FrameLocator } from '@playwright/test';
import { ConfirmLoadPage } from '../../src/pages/OTC/48/09_CONFIRM_LOAD';

for (const scenario of ['flow', 'warnings', 'delayed', 'save-error', 'selection-error', 'wrong-load', 'query-error', 'same-form',
  'invalid-version', 'ack-return-to-inquiry', 'version-after-warning', 'invalid-version-on-open', 'mixed-errors', 'inquiry-invalid-version',
  'persistent-invalid-version', 'final-inquiry-invalid-version', 'navigation-after-submit', 'navigation-before-submit', 'signature-error',
  'toolbar-rendering', 'staged-rendering', 'disabled-ok', 'return-to-confirm-form', 'return-cycle',
  'late-inquiry', 'late-inquiry-after-invalid-version', 'late-inquiry-error',
  'empty-lines', 'empty-lines-after-version', 'delayed-lines', 'empty-without-message', 'unsettled-lines', 'empty-lines-error', 'inquiry-before-line-selection'] as const) {
  test(`Confirm Load follows the current load's forms without replaying submissions: ${scenario}`, async ({ page }) => {
    if (scenario === 'same-form') test.setTimeout(90_000);
    if (scenario === 'return-cycle') test.setTimeout(60_000);
    if (scenario === 'unsettled-lines') test.setTimeout(60_000);
    await page.route('http://jde.test/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
    await page.goto('http://jde.test/');
    await page.setContent('<button id="drop_mainmenu">Menu</button><label>Fast Path<input></label><iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe')!;
    await frame.setContent(`
      <script>
        window.queries = []; window.finds = []; window.opened = 0; window.attempts = []; window.savedForms = []; window.closes = 0;
        window.done = false; window.warningShown = false; window.linesSelected = false; window.invalidShown = false; window.versionWarningShown = false;
        window.emptyShipment = false; window.emptyHeaderChecks = 0;
        async function post() { await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' }); }
        function error(text) { document.getElementById('jdeINYFE').textContent = 'This form has 1 Errors 0 Warnings ' + text; }
        function invalidVersion(mixed = false) {
          document.getElementById('jdeINYFE').textContent = 'This form has ' + (mixed ? '2' : '1') + ' Errors 0 Warnings\\nInvalid Version' + (mixed ? '\\nInvalid Quantity' : '');
        }
        function inquiry() {
          document.body.innerHTML = '<div id="formHeading">Work With Loads</div>' +
            '<select id="AQFormQueryList"><option value="SAVED">Saved package query</option><option value="(new)">(new)</option></select>' +
            '<label>Load Number<input id="filter" name="qbe0_77.4"></label>' +
            '<button id="find" aria-label="Find (Ctrl+Alt+I)">Find</button>' +
            '<button id="row" aria-label="Row (Ctrl+Alt+R)">Row</button>' +
            '<button id="close" aria-label="Close (Ctrl+Alt+L)">Close</button>' +
            '<input type="checkbox" id="selectAll0_77" title="Select all fetched records">' +
            '<table><tr id="hdrRow0_77"><td class="JSGridHeaderCell" colindex="4">Load Number</td></tr><tbody id="records"></tbody></table>' +
            '<div id="menu"></div><div id="jdeINYFE"></div>';
          document.getElementById('AQFormQueryList').onchange = event => {
            window.queries.push(event.target.value);
            document.getElementById('filter').value = '';
            if (${scenario === 'query-error'}) error('Query reset failed');
            if (${scenario === 'inquiry-invalid-version'}) invalidVersion();
          };
          async function find(action) {
            window.finds.push({ action, load: document.getElementById('filter').value, query: document.getElementById('AQFormQueryList').value });
            await post();
            document.getElementById('records').innerHTML = window.done ? '' :
              '<tr id="G0_77_R0"><td><input type="checkbox" name="grs0_77"></td><td colindex="4">' +
              (${scenario === 'wrong-load'} ? '999999' : document.getElementById('filter').value) + '</td></tr>';
          }
          document.getElementById('filter').onkeydown = event => { if (event.key === 'Enter') find('Enter'); };
          document.getElementById('find').onclick = () => find('Find');
          document.getElementById('selectAll0_77').onchange = event => {
            for (const input of document.querySelectorAll('[name="grs0_77"]')) input.checked = event.target.checked;
            event.target.title = event.target.checked ? 'Clear all fetched records' : 'Select all fetched records';
          };
          document.getElementById('row').onclick = () => {
            if (!document.querySelector('[name="grs0_77"]').checked) throw new Error('Select only the current load first');
            document.getElementById('menu').innerHTML = '<a id="confirm">Confirm Load</a>';
            document.getElementById('confirm').onclick = async () => { window.opened++; await post(); stage(0); };
          };
          document.getElementById('close').onclick = () => { window.closes++; document.body.innerHTML = ''; };
          if (${scenario === 'final-inquiry-invalid-version'} && window.done) invalidVersion();
        }
        function stage(index) {
          const returning = ${['return-to-confirm-form', 'return-cycle', 'late-inquiry', 'late-inquiry-after-invalid-version', 'late-inquiry-error', 'empty-lines-after-version', 'inquiry-before-line-selection'].includes(scenario)};
          const titles = returning
            ? ['Confirm Load', 'Delivery Document Selection', 'Printer Selection', 'Shipment Confirmation', 'Confirm Load']
            : ['Load Confirmation', 'Additional Details', 'Additional Details', 'Shipment Confirmation', 'Load Summary'];
          // The live final form has exactly the initial form's identity, including OK.
          const okId = 'ok' + (returning && index === 4 ? 0 : index);
          document.body.innerHTML = '<div id="formHeading">' + titles[index] + '</div>' +
            '<button id="' + okId + '" aria-label="OK (Ctrl+Alt+O)">OK</button><div id="jdeINYFE"></div>';
          if (${scenario === 'invalid-version-on-open'} && index === 0) invalidVersion();
          if (index === 3) {
            const emptyLines = ${['empty-lines', 'empty-lines-error'].includes(scenario)}
              || ${scenario === 'empty-lines-after-version'} && window.emptyShipment;
            const pendingLines = ${['delayed-lines', 'empty-without-message', 'unsettled-lines'].includes(scenario)};
            document.body.insertAdjacentHTML('beforeend', '<input id="allLines" type="checkbox" title="Select all fetched records">' +
              '<table><tbody id="shipmentLines">' + (emptyLines ? '<tr><td>No records found.</td></tr>' : pendingLines ? '' :
              '<tr id="G0_33_R0"><td><input class="line" type="checkbox"></td><td>Line one</td></tr>' +
              '<tr id="G0_33_R1"><td><input class="line" type="checkbox"></td><td>Line two</td></tr>') + '</tbody></table>');
            if (emptyLines || ${scenario === 'empty-without-message'}) {
              // The recorded empty grid retains its checked select-all header.
              document.getElementById('allLines').checked = true;
              document.getElementById('allLines').title = 'Clear all fetched records';
            }
            if (${scenario === 'empty-lines-error'}) error('Empty shipment validation failed');
            if (${['unsettled-lines', 'empty-without-message'].includes(scenario)}) document.body.insertAdjacentHTML('beforeend', '<table hidden><tr><td>No records found.</td></tr></table>');
            if (${scenario === 'unsettled-lines'}) document.getElementById(okId).disabled = true;
            if (${scenario === 'delayed-lines'}) setTimeout(() => {
              document.getElementById('shipmentLines').innerHTML = '<tr id="G0_33_R0"><td><input class="line" type="checkbox"></td><td>Delayed line</td></tr>';
            }, 600);
            document.getElementById('allLines').onchange = event => {
              if (emptyLines || ${scenario === 'empty-without-message'}) window.emptyHeaderChecks++;
              for (const line of document.querySelectorAll('.line')) line.checked = event.target.checked;
              event.target.title = event.target.checked ? 'Clear all fetched records' : 'Select all fetched records';
              window.linesSelected = true;
              if (${scenario === 'selection-error'}) error('Shipment selection failed');
            };
          }
          document.getElementById(okId).onclick = async () => {
            window.attempts.push(index);
            if (index === 3 && [...document.querySelectorAll('.line')].some(line => !line.checked)) throw new Error('All fetched lines must be checked');
            await post();
            if (${scenario === 'ack-return-to-inquiry'} && index === 2) {
              invalidVersion();
              document.getElementById(okId).remove();
              setTimeout(() => { window.done = true; inquiry(); }, 1200);
              return;
            }
            if (${scenario === 'save-error'} && index === 2) { error('Load confirmation failed'); return; }
            if (${scenario === 'mixed-errors'} && index === 2) { invalidVersion(true); return; }
            if (${['late-inquiry-after-invalid-version', 'empty-lines-after-version'].includes(scenario)} && index === 3 && !window.invalidShown) {
              window.invalidShown = true; invalidVersion(); return;
            }
            if (${scenario === 'version-after-warning'} && index === 2 && !window.versionWarningShown) {
              window.versionWarningShown = true;
              document.getElementById('jdeINYFE').textContent = 'This form has 0 Errors 1 Warnings Confirm date';
              return;
            }
            if (${['invalid-version', 'version-after-warning', 'persistent-invalid-version'].includes(scenario)} && index === 2
              && (!window.invalidShown || ${scenario === 'persistent-invalid-version'})) {
              window.invalidShown = true; invalidVersion(); return;
            }
            if (${scenario === 'same-form'}) return;
            if (${scenario === 'warnings'} && index === 0 && !window.warningShown) {
              window.warningShown = true;
              document.getElementById('jdeINYFE').textContent = 'This form has 0 Errors 1 Warnings Confirm shipment date';
              return;
            }
            window.savedForms.push(index);
            if (${scenario === 'empty-lines-after-version'} && index === 3 && !window.emptyShipment) {
              window.emptyShipment = true; stage(2); return;
            }
            if (${scenario === 'toolbar-rendering'} && index === 0) {
              // Same form, changing toolbar: this must not release the next OK.
              document.body.insertAdjacentHTML('beforeend', '<button id="transientToolbar">Help</button>');
              await new Promise(resolve => setTimeout(resolve, 1200));
            }
            if (${scenario === 'staged-rendering'} && index === 0) {
              // JDE can replace controls before replacing the old heading.
              stage(1);
              document.getElementById('formHeading').textContent = 'Load Confirmation';
              await new Promise(resolve => setTimeout(resolve, 150));
              document.getElementById('formHeading').textContent = 'Additional Details';
              return;
            }
            if (${scenario === 'disabled-ok'} && index === 0) {
              // A readable heading with a disabled OK is still rendering.
              stage(1);
              document.getElementById('ok1').disabled = true;
              await new Promise(resolve => setTimeout(resolve, 700));
              document.getElementById('ok1').disabled = false;
              return;
            }
            if (${scenario === 'delayed'}) {
              document.getElementById('formHeading').textContent = '';
              await new Promise(resolve => setTimeout(resolve, 350));
            }
            if (index === 4) {
              if (${scenario === 'return-cycle'}) stage(1);
              else { window.done = true; inquiry(); }
            } else stage(index + 1);
          };
        }
        window.addEventListener('DOMContentLoaded', inquiry);
      </script>
    `);
    const process = new ConfirmLoadPage(page);
    const lateInquiry = ['late-inquiry', 'late-inquiry-after-invalid-version', 'late-inquiry-error', 'inquiry-before-line-selection'].includes(scenario);
    if (lateInquiry) {
      const internals = process as unknown as { selectConfirmationLines(): Promise<void> };
      const selectLines = internals.selectConfirmationLines.bind(process);
      let returnedToInquiry = false;
      internals.selectConfirmationLines = async () => {
        if (scenario !== 'inquiry-before-line-selection') await selectLines();
        // Deterministically finish navigation after the loop entered for the
        // final form, before its readiness snapshot. No timer-dependent race.
        if (!returnedToInquiry && await frame.evaluate(() => (window as any).savedForms.includes(3))) {
          returnedToInquiry = true;
          await frame.evaluate(inquiryError => {
            (window as any).done = true;
            (window as any).inquiry();
            if (inquiryError) (window as any).invalidVersion();
          }, scenario === 'late-inquiry-error');
        }
        if (scenario === 'inquiry-before-line-selection') await selectLines();
      };
    }
    let interruptedSnapshots = 0;
    if (['navigation-after-submit', 'navigation-before-submit', 'signature-error'].includes(scenario)) {
      const internals = process as unknown as { form: { frame: FrameLocator } };
      internals.form.frame = new Proxy(internals.form.frame, {
        get(target, property) {
          if (property === 'locator') return (...args: Parameters<FrameLocator['locator']>) => {
            const locator = target.locator(...args);
            if (args[0] !== 'body') return locator;
            return new Proxy(locator, {
              get(body, method) {
                if (method === 'evaluateAll') return async (...evaluationArgs: unknown[]) => {
                  const shouldInterrupt = await frame.evaluate(() => (window as unknown as { savedForms: number[] }).savedForms.includes(2));
                  if (interruptedSnapshots === 0 && (scenario === 'navigation-before-submit' || shouldInterrupt)) {
                    interruptedSnapshots++;
                    throw new Error(scenario === 'signature-error' ? 'Unexpected signature script failure'
                      : 'locator.evaluateAll: Execution context was destroyed, most likely because of a navigation');
                  }
                  return Reflect.apply(body.evaluateAll, body, evaluationArgs);
                };
                const member = Reflect.get(body, method, body);
                return typeof member === 'function' ? member.bind(body) : member;
              },
            });
          };
          const member = Reflect.get(target, property, target);
          return typeof member === 'function' ? member.bind(target) : member;
        },
      });
    }
    const action = process.confirm('851999', scenario !== 'flow');
    const failure = scenario === 'save-error' ? 'Load confirmation failed'
      : scenario === 'selection-error' ? 'Shipment selection failed'
      : scenario === 'query-error' ? 'Query reset failed'
      : scenario === 'wrong-load' ? 'Returned row must belong to the current load'
      : scenario === 'same-form' ? 'Wait for JDE confirm load form result'
      : scenario === 'unsettled-lines' ? 'Wait for JDE confirm load form result'
      : scenario === 'empty-lines-error' ? 'Empty shipment validation failed'
      : scenario === 'return-cycle' ? 'after 10 submissions; stopping without repeating a save'
      : scenario === 'persistent-invalid-version' ? 'allowed error remains after 1 confirmation'
      : scenario === 'signature-error' ? 'Unexpected signature script failure'
      : ['mixed-errors', 'inquiry-invalid-version', 'final-inquiry-invalid-version', 'late-inquiry-error'].includes(scenario) ? 'error(s); aborting' : '';
    if (failure) await expect(action).rejects.toThrow(failure);
    else await expect(action).resolves.toEqual({ loadNumber: '851999', confirmationForms: scenario === 'ack-return-to-inquiry' ? 3 : scenario === 'empty-lines-after-version' ? 7 : lateInquiry ? 4 : 5, confirmationSubmitted: true });
    if (['navigation-after-submit', 'navigation-before-submit', 'signature-error'].includes(scenario)) expect(interruptedSnapshots).toBe(1);
    const state = await frame.evaluate(() => ({
      queries: (window as unknown as { queries: string[] }).queries,
      finds: (window as unknown as { finds: object[] }).finds,
      opened: (window as unknown as { opened: number }).opened,
      attempts: (window as unknown as { attempts: number[] }).attempts,
      saved: (window as unknown as { savedForms: number[] }).savedForms,
      selected: (window as unknown as { linesSelected: boolean }).linesSelected,
      closes: (window as unknown as { closes: number }).closes,
      emptyHeaderChecks: (window as any).emptyHeaderChecks,
    }));
    if (!failure) {
      expect(state.queries).toEqual(['(new)', '(new)']);
      expect(state.finds).toEqual([{ action: 'Enter', load: '851999', query: '(new)' }, { action: 'Find', load: '851999', query: '(new)' }]);
      expect(state.attempts).toEqual(scenario === 'ack-return-to-inquiry' ? [0, 1, 2] : scenario === 'empty-lines-after-version' ? [0, 1, 2, 3, 3, 2, 3, 4]
        : scenario === 'late-inquiry-after-invalid-version' ? [0, 1, 2, 3, 3]
        : lateInquiry ? [0, 1, 2, 3] : scenario === 'warnings' ? [0, 0, 1, 2, 3, 4]
        : scenario === 'invalid-version' ? [0, 1, 2, 2, 3, 4]
        : scenario === 'version-after-warning' ? [0, 1, 2, 2, 2, 3, 4] : [0, 1, 2, 3, 4]);
      expect(state.saved).toEqual(scenario === 'ack-return-to-inquiry' ? [0, 1] : scenario === 'empty-lines-after-version' ? [0, 1, 2, 3, 2, 3, 4] : lateInquiry ? [0, 1, 2, 3] : [0, 1, 2, 3, 4]);
      expect(state.selected).toBe(!['ack-return-to-inquiry', 'empty-lines', 'empty-without-message'].includes(scenario));
      expect(state.emptyHeaderChecks).toBe(0);
      expect(state.opened).toBe(1);
      expect(state.closes).toBe(scenario === 'flow' ? 0 : 1);
    } else {
      expect(state.closes).toBe(0);
      if (scenario === 'wrong-load' || scenario === 'query-error' || scenario === 'inquiry-invalid-version') expect(state.opened).toBe(0);
      if (scenario === 'same-form') expect(state.attempts).toEqual([0]);
      if (scenario === 'unsettled-lines' || scenario === 'empty-lines-error') {
        expect(state.attempts).toEqual([0, 1, 2]);
        expect(state.selected).toBe(false);
      }
      if (scenario === 'late-inquiry-error') {
        expect(state.attempts).toEqual([0, 1, 2, 3]);
        expect(state.finds).toHaveLength(1);
      }
      if (scenario === 'return-cycle') expect(state.attempts).toEqual([0, 1, 2, 3, 4, 1, 2, 3, 4, 1]);
      if (scenario === 'save-error' || scenario === 'selection-error' || scenario === 'mixed-errors' || scenario === 'signature-error') expect(state.attempts).toEqual([0, 1, 2]);
      if (scenario === 'persistent-invalid-version') expect(state.attempts).toEqual([0, 1, 2, 2]);
      if (scenario === 'final-inquiry-invalid-version') expect(state.attempts).toEqual([0, 1, 2, 3, 4]);
    }
    await expect(page.getByRole('textbox', { name: 'Fast Path' })).toHaveValue('P4960 ODC0002');
    if (scenario === 'flow') {
      // A second load uses the same inquiry and must not navigate through Fast Path.
      await page.getByRole('textbox', { name: 'Fast Path' }).fill('');
      await frame.evaluate(() => { (window as any).done = false; });
      await expect(process.confirm('852000')).resolves.toEqual({
        loadNumber: '852000', confirmationForms: 5, confirmationSubmitted: true,
      });
      expect(await frame.evaluate(() => (window as any).finds.slice(2))).toEqual([
        { action: 'Enter', load: '852000', query: '(new)' },
        { action: 'Find', load: '852000', query: '(new)' },
      ]);
      expect(await frame.evaluate(() => (window as any).closes)).toBe(1);
      expect(await frame.evaluate(() => (window as any).opened)).toBe(2);
      await expect(page.getByRole('textbox', { name: 'Fast Path' })).toHaveValue('');
    }
  });
}

test('rejects a missing load number before opening JDE', async ({ page }) => {
  await expect(new ConfirmLoadPage(page).confirm('')).rejects.toThrow('current numeric load number');
});
