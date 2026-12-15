import { test, expect } from '@playwright/test';
import { LoadingPage } from '../../src/utils/loading';
import { JdeForm } from '../../src/common/form';
import { JdeMessageProcessor } from '../../src/utils/jde_messages';

test('waits for all loaders including replacement indicators and shell loading that starts during application loading', async ({ page }) => {
  await page.setContent(`
    <div id="first" class="af_progressIndicator_indeterminate">Loading</div>
    <div class="af_progressIndicator_indeterminate" hidden>Hidden loader</div>
    <table id="shell" hidden><tr><td>loading...</td></tr></table>
    <iframe name="e1menuAppIframe"></iframe>
  `);
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe')!;
  await frame.setContent('<div id="app" class="af_progressIndicator_indeterminate">Loading</div>');
  // Control completion explicitly. The helper must keep waiting while the
  // original nodes are removed and new visible indicators take their place.
  let finished = false;
  const idle = new LoadingPage(page).wait_for_idle(new JdeForm(page).frame).then(() => { finished = true; });
  await page.locator('#first').evaluate(element => element.remove());
  await page.locator('#shell').evaluate(element => { (element as HTMLElement).hidden = false; });
  await frame.locator('#app').evaluate(element => {
    const replacement = document.createElement('div');
    replacement.id = 'replacement'; replacement.className = 'af_progressIndicator_indeterminate';
    replacement.textContent = 'Still loading'; element.replaceWith(replacement);
  });
  expect(finished).toBe(false);
  await frame.locator('#replacement').evaluate(element => element.remove());
  expect(finished).toBe(false); // Shell loading remains after the application is idle.
  await page.locator('#shell').evaluate(element => { (element as HTMLElement).hidden = true; });
  await idle;
  expect(finished).toBe(true);
});

test('accepts missing and hidden indicators and a missing application iframe', async ({ page }) => {
  await page.setContent('<div class="af_progressIndicator_indeterminate" style="display:none">Loading</div>');
  await new LoadingPage(page).wait_for_idle(new JdeForm(page).frame);
});

test('still blocks a form action until application loading finishes', async ({ page }) => {
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe')!;
  await frame.setContent(`
    <div id="loading" class="af_progressIndicator_indeterminate">Loading</div>
    <button id="action">Action</button>
    <script>window.clicked = false; document.getElementById('action').onclick = () => window.clicked = true;</script>
  `);
  const form = new JdeForm(page);
  const action = form.click_button('Action');
  expect(await frame.evaluate(() => (window as unknown as { clicked: boolean }).clicked)).toBe(false);
  await frame.locator('#loading').evaluate(element => element.remove());
  await action;
  expect(await frame.evaluate(() => (window as unknown as { clicked: boolean }).clicked)).toBe(true);
});

test('ignores hidden stale message panels and rejects visible unknown message formats', async ({ page }) => {
  await page.setContent('<iframe name="e1menuAppIframe"></iframe>');
  const frame = page.frames().find(candidate => candidate.name() === 'e1menuAppIframe')!;
  await frame.setContent('<div id="jdeINYFE" hidden>Old invalid message format</div>');
  const messages = new JdeMessageProcessor(new JdeForm(page));
  expect(await messages.read()).toEqual({ errors: 0, warnings: 0, text: '' });
  await frame.locator('#jdeINYFE').evaluate(element => { (element as HTMLElement).hidden = false; });
  await expect(messages.read()).rejects.toThrow('Unrecognized JDE message panel');
});
