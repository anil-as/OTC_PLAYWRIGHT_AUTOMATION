// File role: Verifies simulated OTC workflow behavior in jde_navigation.spec.ts.

import { test, expect, type Locator, type Page } from '@playwright/test';
import { JdeForm } from '../../src/common/form';
import { JdePopupForm } from '../../src/common/form';
import { JdeMessageProcessor } from '../../src/utils/jde_messages';

for (const scenario of ['after-submit', 'before-submit', 'repeated-navigation', 'loading-document', 'warning', 'error',
  'unknown-panel', 'script-error', 'closed-browser', 'navigation-then-script-error', 'persistent-navigation', 'popup'] as const) {
  test(`shared message reads handle document replacement without replaying actions: ${scenario}`, async ({ page }) => {
    if (scenario !== 'popup') await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
    const target = scenario === 'popup' ? page : page.frames().find(frame => frame.name() === 'e1menuAppIframe')!;
    await target.setContent(`<body>
      <div id="formHeading">Report Literal Entry</div><div id="jdeINYFE"></div>
      <button id="ok">OK</button><div id="done" hidden>Saved</div>
      <script>
        window.clicks=0;
        document.getElementById('ok').onclick=()=>{
          window.clicks++;
          const panel=document.getElementById('jdeINYFE');
          if (${scenario === 'error'}) panel.textContent='This form has 1 Errors 0 Warnings Invalid report literal';
          else if (${scenario === 'unknown-panel'}) panel.textContent='Unexpected unreadable issue format';
          else if (${scenario === 'warning'}&&window.clicks===1) panel.textContent='This form has 0 Errors 1 Warnings Confirm literal';
          else { panel.textContent=''; document.getElementById('done').hidden=false; }
        };
      </script>`);
    const real_form = scenario === 'popup' ? new JdePopupForm(page) : new JdeForm(page);
    let submitted = false;
    let interruptions = 0;
    const maximum = scenario === 'persistent-navigation' ? Infinity
      : scenario === 'repeated-navigation' ? 3 : scenario === 'navigation-then-script-error' ? 2 : 1;
    const wrap = (locator: Locator): Locator => new Proxy(locator, {
      get(panel, property) {
        if (property === 'filter') return (...args: Parameters<Locator['filter']>) => wrap(panel.filter(...args));
        if (property === 'evaluateAll') return async (...args: unknown[]) => {
          if ((submitted || scenario === 'before-submit') && interruptions < maximum) {
            interruptions++;
            if (scenario === 'loading-document') return { ready: false, text: '' };
            if (scenario === 'script-error' || (scenario === 'navigation-then-script-error' && interruptions === 2)) throw new Error('Unexpected issue-panel script error');
            if (scenario === 'closed-browser') throw new Error('Target page, context or browser has been closed');
            throw new Error('locator.evaluateAll: Execution context was destroyed, most likely because of a navigation');
          }
          return Reflect.apply(panel.evaluateAll, panel, args);
        };
        const member = Reflect.get(panel, property, panel);
        return typeof member === 'function' ? member.bind(panel) : member;
      },
    });
    const frame = new Proxy(real_form.frame, {
      get(scope, property) {
        if (property === 'locator') return (...args: Parameters<Page['locator']>) => {
          const locator = scope.locator(...args);
          return args[0] === '#jdeINYFE' ? wrap(locator) : locator;
        };
        const member = Reflect.get(scope, property, scope);
        return typeof member === 'function' ? member.bind(scope) : member;
      },
    });
    const messages = new JdeMessageProcessor({
      frame, error_allowance: undefined,
      wait_for_idle: () => real_form.wait_for_idle(),
      submit_button: name => real_form.submit_button(name),
    });
    const action = messages.action_and_continue(async () => {
      await target.getByRole('button', { name: 'OK', exact: true }).click();
      submitted = true;
    }, () => target.locator('#done').isVisible(), 'open report literal during navigation');
    const failure = scenario === 'error' ? /Invalid report literal/
      : scenario === 'unknown-panel' ? /Unrecognized JDE message panel/
      : scenario === 'script-error' || scenario === 'navigation-then-script-error' ? /Unexpected issue-panel script error/
      : scenario === 'closed-browser' ? /Target page, context or browser has been closed/
      : scenario === 'persistent-navigation' ? /remained unreadable during navigation/ : undefined;
    if (failure) await expect(action).rejects.toThrow(failure);
    else await action;
    expect(await target.evaluate(() => (window as unknown as { clicks: number }).clicks)).toBe(scenario === 'warning' ? 2 : 1);
    if (scenario === 'persistent-navigation') expect(interruptions).toBeGreaterThan(1);
    else expect(interruptions).toBe(maximum);
  });
}

for (const persistent of [false, true]) {
  test(`inquiry selection survives grid refresh without submitting: persistent=${persistent}`, async ({ page }) => {
    await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
    const target = page.frames().find(frame => frame.name() === 'e1menuAppIframe')!;
    await target.setContent(`<div id="jdeINYFE"></div><table><tbody><tr><td>SCH0001</td><td><input type="checkbox"></td></tr></tbody></table><button onclick="window.submissions++">Submit</button>
      <script>window.submissions=0;window.selections=0;document.querySelector('input').onchange=function(){
        window.selections++;if(${persistent} || window.selections===1) setTimeout(()=>{this.checked=false},100);
      };</script>`);
    const form = new JdeForm(page);
    const selection = form.select_row(form.rows_matching_cells(['SCH0001']), 'SCH0001');
    if (persistent) await expect(selection).rejects.toThrow('did not retain its selection');
    else { await selection; await expect(target.getByRole('checkbox')).toBeChecked(); }
    expect(await target.evaluate(() => (window as any).submissions)).toBe(0);
    expect(await target.evaluate(() => (window as any).selections)).toBe(persistent ? 3 : 2);
  });
}
