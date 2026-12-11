import { test, expect } from '@playwright/test';
import { HoldReleasePage } from '../../src/pages/OTC/48/03_HOLD_PROCESS';
import { FastpathPage } from '../../src/utils/Fastpath';
import { JdeForm } from '../../src/common/form';
import { JdeMessageProcessor } from '../../src/utils/jdeMessages';

test('reuses the inquiry for multiple holds and closes it after the final release', async ({ page }) => {
  await page.setContent('<div id="held"></div>');
  const original = {
    navigate: FastpathPage.prototype.navigateTo, select: JdeForm.prototype.selectRow,
    act: JdeForm.prototype.act, fill: JdeForm.prototype.fillField,
    close: JdeForm.prototype.closeApplication, action: JdeMessageProcessor.prototype.actionAndContinue,
    submit: JdeMessageProcessor.prototype.submitAndContinue,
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
  }
});
