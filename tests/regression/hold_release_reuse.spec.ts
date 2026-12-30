// File role: Verifies simulated OTC workflow behavior in hold_release_reuse.spec.ts.

import { test, expect } from '@playwright/test';
import { HoldReleasePage } from '../../src/pages/otc/48/03_hold_process';
import { FastpathPage } from '../../src/utils/fastpath';
import { JdeForm } from '../../src/common/form';
import { JdeMessageProcessor } from '../../src/utils/jde_messages';

test('refreshes a Record Reserved Find warning without pressing OK', async ({ page }) => {
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames()[1];
  await frame.setContent(`
    <div id="formHeading">Work With Held Orders</div>
    <div id="jdeINYFE"></div>
    <form><input name="qbe0_1.3" aria-label="Order Number" value=""><button id="find" type="submit" aria-label="Find (Ctrl+Alt+I)">Find</button></form>
    <button id="ok" aria-label="OK (Ctrl+Alt+O)">OK</button>
    <div id="jdeGridHeaderBack0_1"><table><tbody><tr id="hdrRow0_1"><td class="JSGridHeaderCell" colindex="2">Hd Cd</td></tr></tbody></table></div>
    <div id="jdeGridBack0_1"><table><tbody></tbody></table></div>
    <script>
      window.finds=0;window.acknowledgements=0;
      document.querySelector('form').onsubmit=event=>{
        event.preventDefault();
        window.finds++;
        document.querySelector('#jdeGridBack0_1 tbody').innerHTML='<tr><td>482824</td><td>C1</td></tr>';
        document.querySelector('#jdeINYFE').textContent=window.finds < 3
          ? 'This form has 0 Errors 1 Warnings\\nIssues (click each label for more information):\\nRecord Reserved\\nPlease look for the highlighted fields'
          : 'This form has 0 Errors 0 Warnings';
      };
      document.querySelector('#ok').onclick=()=>window.acknowledgements++;
    </script>`);
  const original = { idle: JdeForm.prototype.wait_for_idle, submit: JdeForm.prototype.submit_action };
  try {
    JdeForm.prototype.wait_for_idle = async () => {};
    JdeForm.prototype.submit_action = async function(action) { await action(); };
    await (new HoldReleasePage(page) as unknown as { find_order: (order: string) => Promise<void> }).find_order('482824');
    expect(await frame.evaluate(() => ({ finds: (window as any).finds, acknowledgements: (window as any).acknowledgements })))
      .toEqual({ finds: 3, acknowledgements: 0 });
  } finally {
    JdeForm.prototype.wait_for_idle = original.idle;
    JdeForm.prototype.submit_action = original.submit;
  }
});

for (const scenario of ['first', 'second', 'persistent', 'other', 'mixed'] as const) {
test(`reservation Find recovery: ${scenario}`, async ({ page }) => {
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames()[1];
  await frame.setContent(`
    <div id="formHeading">Work With Held Orders</div>
    <input name="qbe0_1.3" aria-label="Order Number" value="102">
    <div id="jdeINYFE"></div><a>Row</a><button id="release">Release</button>
    <button id="find" aria-label="Find (Ctrl+Alt+I)">Find</button>
    <table><tr id="held"><td><input type="checkbox"></td><td>102</td><td>C1</td></tr></table>
    <script>
      window.finds=0;window.releases=0;
      const scenario=${JSON.stringify(scenario)};
      const panel=document.querySelector('#jdeINYFE');
      const rejected=()=>{panel.textContent='This form has '+(scenario==='mixed'?2:1)+' Errors 0 Warnings\\nIssues (click each label for more information):\\n'+(scenario==='other'?'Invalid Order':scenario==='mixed'?'Reserved by SAFEELA KA\\nInvalid Order':'Reserved by SAFEELA KA')+'\\nPlease look for the highlighted fields';};
      document.querySelector('#release').onclick=()=>{
        window.releases++;
        if(window.finds < (scenario==='first'?1:scenario==='second'?2:99)) rejected();
        else document.querySelector('#held').remove();
      };
      document.querySelector('#find').onclick=()=>{
        window.finds++;
        if(window.finds < (scenario==='first'?1:scenario==='second'?2:99)) rejected();
        else panel.textContent='';
      };
    </script>`);
  const original = { navigate: FastpathPage.prototype.navigate_to,
    idle: JdeForm.prototype.wait_for_idle, submit: JdeForm.prototype.submit_action };
  const release = new HoldReleasePage(page);
  (release as unknown as { find_order: () => Promise<void> }).find_order = async () => {};
  try {
    FastpathPage.prototype.navigate_to = async () => {};
    JdeForm.prototype.wait_for_idle = async () => {};
    JdeForm.prototype.submit_action = async function(action) {
      await action();
      await new JdeMessageProcessor(this).abort_on_errors('complete JDE submission');
    };
    if (scenario==='first' || scenario==='second') await release.release('102','C1','secret',false);
    else await expect(release.release('102','C1','secret',false)).rejects.toThrow(scenario==='other'?'Invalid Order':'Reserved by');
    const state = await frame.evaluate(() => ({ finds: (window as any).finds, releases: (window as any).releases }));
    expect(state.finds).toBe(scenario==='first'?1:scenario==='other'||scenario==='mixed'?0:2);
    expect(state.releases).toBe(scenario==='first'||scenario==='second'?2:1);
  } finally {
    FastpathPage.prototype.navigate_to = original.navigate;
    JdeForm.prototype.wait_for_idle = original.idle;
    JdeForm.prototype.submit_action = original.submit;
  }
});
}

test('reuses the inquiry for multiple holds and closes it after the final release', async ({ page }) => {
  await page.setContent('<div id="held"></div>');
  const original = {
    navigate: FastpathPage.prototype.navigate_to, select: JdeForm.prototype.select_row,
    act: JdeForm.prototype.act, fill: JdeForm.prototype.fill_field,
    close: JdeForm.prototype.close_application, action: JdeMessageProcessor.prototype.action_and_continue,
    submit: JdeMessageProcessor.prototype.submit_and_continue,
    visible: JdeForm.prototype.is_field_visible,
  };
  const events: string[] = [];
  const release = new HoldReleasePage(page);
  const internal = release as unknown as {
    find_order: (number: string) => Promise<void>;
    held_row: () => ReturnType<typeof page.locator>;
  };
  let query = 0;
  try {
    FastpathPage.prototype.navigate_to = async () => { events.push('open'); };
    JdeForm.prototype.select_row = async () => {};
    JdeForm.prototype.act = async () => {};
    JdeForm.prototype.fill_field = async () => {};
    JdeForm.prototype.close_application = async () => { events.push('close'); };
    JdeMessageProcessor.prototype.action_and_continue = async () => {};
    JdeForm.prototype.is_field_visible = async () => true;
    JdeMessageProcessor.prototype.submit_and_continue = async () => { await page.locator('#held').evaluate(el => el.remove()); };
    internal.held_row = () => page.locator('#held');
    internal.find_order = async number => {
      events.push(`find-${number}`);
      if (query++ % 2 === 0) await page.evaluate(() => { document.body.innerHTML = '<div id="held"></div>'; });
    };
    await release.release('101', 'C1', 'secret', false);
    await release.release('102', 'C1', 'secret', false);
    expect(events).toEqual(['open', 'find-101', 'find-101', 'find-102', 'find-102']);
    await release.close();
    await release.close();
    expect(events.at(-1)).toBe('close');
    expect(events.filter(event => event === 'close')).toHaveLength(1);
  } finally {
    FastpathPage.prototype.navigate_to = original.navigate;
    JdeForm.prototype.select_row = original.select;
    JdeForm.prototype.act = original.act;
    JdeForm.prototype.fill_field = original.fill;
    JdeForm.prototype.close_application = original.close;
    JdeMessageProcessor.prototype.action_and_continue = original.action;
    JdeMessageProcessor.prototype.submit_and_continue = original.submit;
    JdeForm.prototype.is_field_visible = original.visible;
  }
});

for (const destination of ['inquiry', 'password'] as const) {
test(`handles release to ${destination} and verifies it with a fresh inquiry`, async ({ page }) => {
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames()[1];
  await frame.setContent(`
    <div id="formHeading">Work With Held Orders</div>
    <input name="qbe0_1.3" aria-label="Order Number" value="102">
    <a>Row</a><button id="release">Release</button>
    <table><tr id="held"><td><input type="checkbox"></td><td>102</td><td>C1</td></tr></table>
    <script>document.querySelector('#release').onclick = () => {
      ${destination === 'inquiry' ? "document.querySelector('#held').remove();" : `
        setTimeout(() => {
          document.body.innerHTML = '<div id="formHeading">Password Confirmation</div><input aria-label="Password"><button id="ok" aria-label="OK (Ctrl+Alt+O)">OK</button>';
          document.querySelector('#ok').onclick = () => {
            if (document.querySelector('input').value !== 'secret') throw new Error('Missing password');
            document.body.innerHTML = '<div id="formHeading">Work With Held Orders</div><input name="qbe0_1.3" aria-label="Order Number" value="102">';
          };
        }, 50);
      `}
    };</script>
  `);
  const original = {
    navigate: FastpathPage.prototype.navigate_to, idle: JdeForm.prototype.wait_for_idle,
    submit: JdeForm.prototype.submit_action,
  };
  const release = new HoldReleasePage(page);
  const internal = release as unknown as {
    find_order: (number: string) => Promise<void>;
    order_filter: () => ReturnType<typeof page.locator>;
  };
  const filter = internal.order_filter();
  // A destination poll must never auto-wait for a vanished inquiry field.
  filter.inputValue = async () => { throw new Error('Separate inquiry value read during navigation'); };
  internal.order_filter = () => filter;
  let queries = 0;
  internal.find_order = async number => { expect(number).toBe('102'); queries++; };
  let submissions = 0;
  try {
    FastpathPage.prototype.navigate_to = async () => {};
    JdeForm.prototype.wait_for_idle = async () => {};
    JdeForm.prototype.submit_action = async action => { submissions++; await action(); };
    await release.release('102', 'C1', 'secret', false);
    expect(submissions).toBe(destination === 'inquiry' ? 1 : 2);
    expect(queries).toBe(2);
    await expect(frame.locator('#held')).toHaveCount(0);
  } finally {
    FastpathPage.prototype.navigate_to = original.navigate;
    JdeForm.prototype.wait_for_idle = original.idle;
    JdeForm.prototype.submit_action = original.submit;
  }
});
}
