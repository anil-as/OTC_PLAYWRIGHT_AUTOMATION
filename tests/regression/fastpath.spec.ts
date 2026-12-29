// File role: Verifies simulated OTC workflow behavior in fastpath.spec.ts.

import { test, expect } from '@playwright/test';
import { FastpathPage } from '../../src/utils/fastpath';

test('retries an ignored Fast Path launch when the application iframe still contains Welcome', async ({ page }) => {
  await page.route('http://jde.test/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Home</h1>' }));
  await page.goto('http://jde.test/');
  await page.setContent(`
    <button id="drop_mainmenu">Menu</button><label>Fast Path<input id="fastpath"></label>
    <iframe name="e1menuAppIframe" src="http://jde.test/jde/Welcome.mafService"></iframe>
    <script>
      window.launches = [];
      document.getElementById('fastpath').onkeydown = event => {
        if (event.key !== 'Enter') return;
        window.launches.push(event.target.value);
        if (window.launches.length === 1) return;
        document.querySelector('iframe').remove();
        const frame = document.createElement('iframe');
        frame.name = 'e1menuAppIframe';
        frame.srcdoc = '<button aria-label="Add (Ctrl+Alt+A)">Add</button>';
        document.body.appendChild(frame);
      };
    </script>
  `);
  const add = page.frameLocator('iframe[name="e1menuAppIframe"]').getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true });
  await new FastpathPage(page).navigate_to('P42101 ODC0002', add);
  await expect(add).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { launches: string[] }).launches))
    .toEqual(['P42101 ODC0002', 'P42101 ODC0002']);
});
