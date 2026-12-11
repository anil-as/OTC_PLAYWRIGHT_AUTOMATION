import { test, expect } from '@playwright/test';
import { SalesOrderEntryPage } from '../../src/pages/OTC/48/02_SALES_ORDER_ENTRY';

for (const scenario of ['atomic', 'navigation', 'script-error'] as const) {
  test(`Hold Code capture uses one navigation-safe snapshot: ${scenario}`, async ({ page }) => {
    await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames()[1];
    await frame.setContent('<label>Hold Code<input value="C1"></label>');
    const captured: string[] = [];
    const sales = new SalesOrderEntryPage(page, async value => { captured.push(value); });
    const internals = sales as any;
    const actualFrame = internals.form.frame;
    let reads = 0;
    internals.form.frame = new Proxy(actualFrame, {
      get(target, property) {
        if (property === 'getByRole') return (...args: any[]) => {
          const locator = target.getByRole(...args);
          return new Proxy(locator, {
            get(inner, method) {
              if (method === 'isVisible' || method === 'inputValue') return () => { throw new Error('Split Hold Code reads can race with form replacement'); };
              if (method === 'evaluateAll') return async (...params: any[]) => {
                reads++;
                if (reads === 1 && scenario !== 'atomic') throw new Error(scenario === 'navigation'
                  ? 'Execution context was destroyed, most likely because of a navigation' : 'Unexpected hold snapshot failure');
                return inner.evaluateAll(...params);
              };
              const value = Reflect.get(inner, method, inner);
              return typeof value === 'function' ? value.bind(inner) : value;
            },
          });
        };
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const action = internals.holds.capture({ errors: 0, warnings: 1, text: 'This order is on hold' });
    if (scenario === 'script-error') {
      await expect(action).rejects.toThrow('Unexpected hold snapshot failure');
      expect(captured).toEqual([]);
    } else {
      await action;
      expect(captured).toEqual(['C1']);
      expect(reads).toBe(scenario === 'atomic' ? 1 : 2);
    }
  });
}

for (const outcome of ['saved', 'error'] as const) {
  test(`waits after the hold warning confirmation for delayed sales-order ${outcome}`, async ({ page }) => {
    await page.route('http://jde.test/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
    await page.goto('http://jde.test/');
    await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
    const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe')!;
    await frame.setContent(`
      <div id="formHeading">Enter New Order</div>
      <label>OrderDate<input value="12/09/2026"></label>
      <label>Previous Order Number<input id="previous" value="482000"></label>
      <label>Hold Code<input id="hold" value="C1"></label>
      <div id="jdeINYFE"></div>
      <button aria-label="Submit and Enter New" aria-description="Ctrl+Shift+N" id="submit">Submit</button>
      <script>
        window.submits = 0;
        document.getElementById('submit').onclick = async () => {
          window.submits++;
          await fetch('/jde/E1VirtualClient.mafService', { method: 'POST' });
          const panel = document.getElementById('jdeINYFE');
          panel.textContent = 'This form has 0 Errors 1 Warnings This order is on the following hold(s):';
          if (window.submits === 2) {
            // JDE retains the acknowledged warning with no visible spinner
            // until the next form and Previous Order Number are rendered.
            setTimeout(() => {
              if (${outcome === 'error'}) {
                panel.textContent = 'This form has 1 Errors 0 Warnings Order save failed';
              } else {
                document.getElementById('formHeading').textContent = 'Order Header Revisions';
                document.getElementById('previous').value = '482488';
                document.getElementById('hold').value = '';
              }
            }, 1800);
          }
        };
      </script>
    `);
    const captured: string[] = [];
    let releasePreparation!: () => void;
    let waitingForPreparation = false;
    const preparation = new Promise<void>(resolve => { releasePreparation = resolve; });
    const sales = new SalesOrderEntryPage(page, async code => { captured.push(code); }, undefined, async () => {
      waitingForPreparation = true;
      await preparation;
    });
    await sales.calculateDeliveryDate();
    const submission = sales.submitOrder();
    await expect.poll(() => waitingForPreparation).toBe(true);
    expect(await frame.evaluate(() => (window as unknown as { submits: number }).submits)).toBe(0);
    releasePreparation();
    if (outcome === 'error') {
      await expect(submission).rejects.toThrow('Order save failed');
      await expect(frame.locator('#previous')).toHaveValue('482000');
    } else {
      await submission;
      const order = await sales.recordCreatedOrder('local');
      expect(order.orderNumber).toBe('482488');
      expect(order.holdCodes).toEqual(['C1']);
    }
    expect(captured).toEqual(['C1']);
    expect(await frame.evaluate(() => (window as unknown as { submits: number }).submits)).toBe(2);
  });
}
