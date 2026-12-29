// File role: Verifies simulated OTC workflow behavior in sales_order_header.spec.ts.

import { test, expect } from '@playwright/test';
import { SalesOrderEntryPage } from '../../src/pages/otc/48/02_sales_order_entry';

for (const destination of ['template', 'template-warning', 'template-warning-jde-title', 'template-warning-delayed', 'direct'] as const) {
  test(`sales header recognizes its visible destination without resubmitting: ${destination}`, async ({ page }) => {
    await page.route('http://jde.test/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
    await page.goto('http://jde.test/');
    await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe')!;
    await frame.setContent(`
      <div id="formHeading" role="heading">Sales Order Header</div>
      <button id="save">Save and Continue</button><div id="jdeINYFE"></div>
      <script>
        window.saves = 0; window.closes = 0;
        function detail() {
          document.body.innerHTML = '<div id="formHeading" role="heading">Enter New Order</div>' +
            '<button aria-label="Submit and Enter New" aria-description="Ctrl+Shift+N">Submit</button>';
        }
        document.getElementById('save').onclick = async () => {
          window.saves++;
          await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' });
          if (${destination.startsWith('template-warning')} && window.saves === 1) {
            document.getElementById('jdeINYFE').textContent = 'This form has 0 Errors 1 Warnings Duplicate Customer Order Number';
            return;
          }
          if (${destination === 'direct'}) { detail(); return; }
          // An acknowledged warning can remain visible after the POST response,
          // with no spinner, until JDE renders the template destination.
          if (${destination === 'template-warning-delayed'}) await new Promise(resolve => setTimeout(resolve, 1200));
          // Cached hidden headings must not invalidate the visible destination.
          document.body.innerHTML = '<div id="formHeading" role="heading" hidden>Cached Sales Header</div>' +
            '<div id="${destination === 'template-warning-jde-title' ? 'jdeFormTitle' : 'formHeading'}" ${destination === 'template-warning-jde-title' ? '' : 'role="heading"'}>&nbsp;Work&nbsp;With&nbsp;Available&nbsp;Order&nbsp;Templates</div>';
          setTimeout(() => {
            const close = document.createElement('button');
            close.setAttribute('aria-label', 'Close (Ctrl+Alt+L)'); close.textContent = 'Close';
            close.onclick = () => { window.closes++; detail(); };
            document.body.appendChild(close);
          }, 200);
        };
      </script>
    `);
    await new SalesOrderEntryPage(page).save_header();
    expect(await frame.evaluate(() => ({
      saves: (window as unknown as { saves: number }).saves,
      closes: (window as unknown as { closes: number }).closes,
    }))).toEqual({ saves: destination.startsWith('template-warning') ? 2 : 1, closes: destination === 'direct' ? 0 : 1 });
    await expect(frame.getByRole('button', { name: 'Submit and Enter New', exact: true })).toBeVisible();
  });
}
