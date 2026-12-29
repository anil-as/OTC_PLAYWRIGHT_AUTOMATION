// File role: Verifies simulated OTC workflow behavior in jde_messages.spec.ts.

import { test, expect } from '@playwright/test';
import { JdeForm } from '../../src/common/form';
import { JdeMessageProcessor } from '../../src/utils/jde_messages';

for (const scenario of ['unchanged-warnings', 'persistent-warning', 'error-before', 'error-after', 'error-on-confirm', 'completed-with-warning', 'loading'] as const) {
  test(`shared JDE submission handles ${scenario}`, async ({ page }) => {
    await page.route('http://jde.test/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
    await page.goto('http://jde.test/');
    await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe')!;
    await frame.setContent(`
      <div id="formHeading">Test Entry</div>
      <div id="jdeINYFE">${scenario === 'error-before' ? 'This form has 1 Errors 2 Warnings Invalid item' : ['unchanged-warnings', 'completed-with-warning'].includes(scenario) ? 'This form has 0 Errors 2 Warnings Date warnings' : ''}</div>
      <div id="loading" class="af_progressIndicator_indeterminate" style="display:none">Loading</div>
      <button aria-label="OK (Ctrl+Alt+O)" id="ok">OK</button><div id="done" hidden>Saved</div>
      <script>
        window.clicks = 0; window.clicked_while_loading = false;
        const panel = document.getElementById('jdeINYFE');
        const loading = document.getElementById('loading');
        if (${scenario === 'loading'}) {
          loading.style.display = 'block';
          setTimeout(() => { loading.style.display = 'none'; }, 150);
        }
        document.getElementById('ok').onclick = async () => {
          window.clicks++;
          if (loading.style.display !== 'none') window.clicked_while_loading = true;
          loading.style.display = 'block';
          await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' });
          setTimeout(() => {
            if (${scenario === 'error-after'} || (${scenario === 'error-on-confirm'} && window.clicks === 2)) {
              panel.textContent = 'This form has 1 Errors 2 Warnings Invalid inventory';
            } else if (${scenario === 'persistent-warning' || scenario === 'error-on-confirm'}) {
              panel.textContent = 'This form has 0 Errors 1 Warnings Confirm date';
            } else if (${scenario === 'completed-with-warning'} || ${scenario === 'loading'} || window.clicks === 3) {
              document.getElementById('done').hidden = false;
              // Keep the previous warning panel to prove completion prevents resubmission.
            }
            loading.style.display = 'none';
          }, 100);
        };
      </script>
    `);
    const messages = new JdeMessageProcessor(new JdeForm(page));
    const submission = messages.submit_and_continue('OK (Ctrl+Alt+O)',
      () => frame.locator('#done').isVisible(), `test ${scenario}`);
    if (scenario.startsWith('error-')) await expect(submission).rejects.toThrow('error(s); aborting');
    else if (scenario === 'persistent-warning') await expect(submission).rejects.toThrow('warnings remain after 1 confirmation');
    else await submission;
    expect(await frame.evaluate(() => (window as unknown as { clicks: number }).clicks)).toBe(
      scenario === 'error-before' ? 0 : scenario === 'unchanged-warnings' ? 3 : ['persistent-warning', 'error-on-confirm'].includes(scenario) ? 2 : 1);
    expect(await frame.evaluate(() => (window as unknown as { clicked_while_loading: boolean }).clicked_while_loading)).toBe(false);
  });
}

test('shared field checks stop on validation errors', async ({ page }) => {
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe')!;
  await frame.setContent(`
    <label>Item Number<input id="item"></label><div id="jdeINYFE"></div>
    <script>document.getElementById('item').onblur = () => {
      document.getElementById('jdeINYFE').textContent = 'This form has 1 Errors 0 Warnings Item does not exist';
    };</script>
  `);
  await expect(new JdeForm(page).fill_field('Item Number', 'INVALID')).rejects.toThrow('Item does not exist');
});

test('Invalid Version remains an error on forms without the Confirm Load exception', async ({ page }) => {
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe')!;
  await frame.setContent('<div id="jdeINYFE">This form has 1 Errors 0 Warnings\nInvalid Version</div>');
  await expect(new JdeMessageProcessor(new JdeForm(page)).abort_on_errors('ordinary form')).rejects.toThrow('error(s); aborting');
});
