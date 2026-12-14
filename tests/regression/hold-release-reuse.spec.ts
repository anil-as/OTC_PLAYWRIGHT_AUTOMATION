import { test, expect } from '@playwright/test';
import { HoldReleasePage } from '../../src/pages/OTC/48/03_HOLD_PROCESS';
import { FastpathPage } from '../../src/utils/Fastpath';
import { JdeForm } from '../../src/common/form';
import { JdeMessageProcessor } from '../../src/utils/jdeMessages';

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
  const original = { navigate: FastpathPage.prototype.navigateTo,
    idle: JdeForm.prototype.waitForIdle, submit: JdeForm.prototype.submitAction };
  const release = new HoldReleasePage(page);
  (release as unknown as { findOrder: () => Promise<void> }).findOrder = async () => {};
  try {
    FastpathPage.prototype.navigateTo = async () => {};
    JdeForm.prototype.waitForIdle = async () => {};
    JdeForm.prototype.submitAction = async function(action) {
      await action();
      await new JdeMessageProcessor(this).abortOnErrors('complete JDE submission');
    };
    if (scenario==='first' || scenario==='second') await release.release('102','C1','secret',false);
    else await expect(release.release('102','C1','secret',false)).rejects.toThrow(scenario==='other'?'Invalid Order':'Reserved by');
    const state = await frame.evaluate(() => ({ finds: (window as any).finds, releases: (window as any).releases }));
    expect(state.finds).toBe(scenario==='first'?1:scenario==='other'||scenario==='mixed'?0:2);
    expect(state.releases).toBe(scenario==='first'||scenario==='second'?2:1);
  } finally {
    FastpathPage.prototype.navigateTo = original.navigate;
    JdeForm.prototype.waitForIdle = original.idle;
    JdeForm.prototype.submitAction = original.submit;
  }
});
}

test('reuses the inquiry for multiple holds and closes it after the final release', async ({ page }) => {
  await page.setContent('<div id="held"></div>');
  const original = {
    navigate: FastpathPage.prototype.navigateTo, select: JdeForm.prototype.selectRow,
    act: JdeForm.prototype.act, fill: JdeForm.prototype.fillField,
    close: JdeForm.prototype.closeApplication, action: JdeMessageProcessor.prototype.actionAndContinue,
    submit: JdeMessageProcessor.prototype.submitAndContinue,
    visible: JdeForm.prototype.isFieldVisible,
  };
  const events: string[] = [];
  const release = new HoldReleasePage(page);
  const internal = release as unknown as {
    findOrder: (number: string) => Promise<void>;
    heldRow: () => ReturnType<typeof page.locator>;
  };
  let query = 0;
  try {
    FastpathPage.prototype.navigateTo = async () => { events.push('open'); };
    JdeForm.prototype.selectRow = async () => {};
    JdeForm.prototype.act = async () => {};
    JdeForm.prototype.fillField = async () => {};
    JdeForm.prototype.closeApplication = async () => { events.push('close'); };
    JdeMessageProcessor.prototype.actionAndContinue = async () => {};
    JdeForm.prototype.isFieldVisible = async () => true;
    JdeMessageProcessor.prototype.submitAndContinue = async () => { await page.locator('#held').evaluate(el => el.remove()); };
    internal.heldRow = () => page.locator('#held');
    internal.findOrder = async number => {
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
    FastpathPage.prototype.navigateTo = original.navigate;
    JdeForm.prototype.selectRow = original.select;
    JdeForm.prototype.act = original.act;
    JdeForm.prototype.fillField = original.fill;
    JdeForm.prototype.closeApplication = original.close;
    JdeMessageProcessor.prototype.actionAndContinue = original.action;
    JdeMessageProcessor.prototype.submitAndContinue = original.submit;
    JdeForm.prototype.isFieldVisible = original.visible;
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
    navigate: FastpathPage.prototype.navigateTo, idle: JdeForm.prototype.waitForIdle,
    submit: JdeForm.prototype.submitAction,
  };
  const release = new HoldReleasePage(page);
  const internal = release as unknown as {
    findOrder: (number: string) => Promise<void>;
    orderFilter: () => ReturnType<typeof page.locator>;
  };
  const filter = internal.orderFilter();
  // A destination poll must never auto-wait for a vanished inquiry field.
  filter.inputValue = async () => { throw new Error('Separate inquiry value read during navigation'); };
  internal.orderFilter = () => filter;
  let queries = 0;
  internal.findOrder = async number => { expect(number).toBe('102'); queries++; };
  let submissions = 0;
  try {
    FastpathPage.prototype.navigateTo = async () => {};
    JdeForm.prototype.waitForIdle = async () => {};
    JdeForm.prototype.submitAction = async action => { submissions++; await action(); };
    await release.release('102', 'C1', 'secret', false);
    expect(submissions).toBe(destination === 'inquiry' ? 1 : 2);
    expect(queries).toBe(2);
    await expect(frame.locator('#held')).toHaveCount(0);
  } finally {
    FastpathPage.prototype.navigateTo = original.navigate;
    JdeForm.prototype.waitForIdle = original.idle;
    JdeForm.prototype.submitAction = original.submit;
  }
});
}
