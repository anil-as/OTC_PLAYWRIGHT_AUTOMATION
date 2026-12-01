import { expect, type Page } from '@playwright/test';
import { jdeLocators } from '../../../jde/locators';

/** Screen-local shell wrapper retained for reference; shared pages use pages/utils/Loading. */
export class JdePage {
  constructor(protected readonly page: Page) {}

  async waitForIdle() {
    // A hidden/absent indicator is idle; never click the loading overlay.
    await this.page.locator(jdeLocators.loadingIndicator).waitFor({
      state: 'hidden',
      timeout: 60_000,
    });
  }

  async verifyDashboardLoaded() {
    // Login and home reuse the menu URL, so check a dashboard control rather than only the URL.
    await expect(this.page.locator(jdeLocators.mainMenu)).toBeVisible({ timeout: 60_000 });
    await this.waitForIdle();
  }
}
