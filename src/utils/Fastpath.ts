import { expect, type Locator, type Page } from '@playwright/test';
import { LoadingPage } from './Loading';
import { jdeLocators } from '../common/locators';
import { JdeForm } from '../common/form';
import { JdeMessageProcessor } from './jdeMessages';

/** Open any application/version in the current authenticated JDE shell. */
export class FastpathPage extends LoadingPage {
  async navigateTo(application: string, destination?: Locator) {
    const fastpath = await this.prepare(application);
    console.info(`[JDE] Opening ${application}; waiting for its application controls.`);
    await fastpath.press('Enter');
    const frame = this.page.frameLocator(jdeLocators.applicationFrame);
    const control = destination ?? frame.locator(jdeLocators.formHeading);
    try {
      await expect(control).toBeVisible({ timeout: 15_000 });
    } catch {
      // Only retry an ignored launch from the home shell. Never re-launch an
      // application already present, which could discard a form's current state.
      await this.waitForIdle();
      if (this.isHomeFrame()
        && await this.page.locator(jdeLocators.mainMenu).isVisible()) {
        console.info(`[JDE] ${application} did not open from the home shell; retrying Fast Path using keyboard input.`);
        const retry = await this.prepare(application);
        await retry.fill('');
        await retry.pressSequentially(application);
        await expect(retry).toHaveValue(application);
        await retry.press('Enter');
      }
    }
    await this.waitForReady(control, `Open ${application}`, frame);
    await new JdeMessageProcessor(new JdeForm(this.page)).abortOnErrors(`open ${application}`);
    console.info(`[JDE] ${application} is ready.`);
  }

  private isHomeFrame(): boolean {
    // JDE renders Welcome inside the same iframe later used by RunApp.
    const applicationFrame = this.page.frame({ name: 'e1menuAppIframe' });
    if (!applicationFrame) return true;
    const url = applicationFrame.url();
    if (url === 'about:blank') return true;
    try {
      return /\/(?:Welcome\.mafService|share\/https_dummy\.html)$/i.test(new URL(url).pathname);
    } catch {
      return false;
    }
  }

  async openPopup(application: string): Promise<Page> {
    const fastpath = await this.prepare(application);
    const [popup] = await Promise.all([
      this.page.waitForEvent('popup', { timeout: 60_000 }),
      fastpath.press('Enter'),
    ]);
    return popup;
  }

  private async prepare(application: string): Promise<Locator> {
    if (!application.trim()) throw new Error('A JDE Fast Path application is required.');

    await this.waitForIdle();
    const fastpath = this.page.getByRole('textbox', { name: 'Fast Path', exact: true });
    if (!(await fastpath.isVisible())) {
      // The menu can already be open from a previous navigation in the same session.
      await this.page.locator(jdeLocators.mainMenu).click();
    }
    await expect(fastpath).toBeVisible();
    // fill replaces any previous value, including an earlier application code.
    await fastpath.fill(application);
    await expect(fastpath).toHaveValue(application);
    return fastpath;
  }
}
