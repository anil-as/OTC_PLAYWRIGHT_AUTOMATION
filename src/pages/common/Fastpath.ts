import { expect } from '@playwright/test';
import { LoadingPage } from '../utils/Loading';
import { jdeLocators } from '../../jde/locators';

/** Open any application/version in the current authenticated JDE shell. */
export class FastpathPage extends LoadingPage {
  async navigateTo(application: string) {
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
    await fastpath.press('Enter');
    await this.waitForIdle();
    // Callers must still wait for a destination-specific control: an idle shell
    // does not guarantee the requested application's form has appeared yet.
  }
}
