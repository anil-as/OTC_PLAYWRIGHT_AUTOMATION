// File role: Verifies simulated OTC workflow behavior in submission_response.spec.ts.

import { test, expect, type Page } from '@playwright/test';
import { JdeForm } from '../../src/common/form';

for (const scenario of ['success', 'http-error', 'pending-response', 'no-request'] as const) {
  test(`server-backed submission handles its response without replay: ${scenario}`, async ({ page }) => {
    await page.route('http://jde.test/**', async route => {
      if (route.request().method() === 'POST') {
        if (scenario === 'pending-response') return; // Keep the sent request unresolved.
        await route.fulfill({ status: scenario === 'http-error' ? 503 : 200, body: 'ok' });
      } else await route.fulfill({ contentType: 'text/html', body: '<html></html>' });
    });
    await page.goto('http://jde.test/');
    await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames()[1];
    await frame.setContent(`<button id="save">Save and Continue</button><script>
      window.clicks=0;document.getElementById('save').onclick=()=>{window.clicks++;
      if (${scenario !== 'no-request'}) fetch('/jde/E1VirtualClient.mafService',{method:'POST'});};
    </script>`);
    const bounded_page = new Proxy(page, {
      get(target, property) {
        if (property === 'waitForResponse') return (predicate: Parameters<Page['waitForResponse']>[0]) => target.waitForResponse(predicate, { timeout: 500 });
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const emitter = page as unknown as { listenerCount(event: string): number };
    const initial_listeners = emitter.listenerCount('request');
    const action = new JdeForm(bounded_page).submit_button('Save and Continue');
    if (scenario === 'success') await action;
    else await expect(action).rejects.toThrow(scenario === 'http-error' ? 'HTTP 503'
      : scenario === 'pending-response' ? /Save and Continue: no submission response.*1 matching POST.*outcome is unknown/
      : /no submission response.*0 matching POST.*without repeating the action/);
    expect(await frame.evaluate(() => (window as any).clicks)).toBe(1);
    expect(emitter.listenerCount('request')).toBe(initial_listeners);
  });
}
