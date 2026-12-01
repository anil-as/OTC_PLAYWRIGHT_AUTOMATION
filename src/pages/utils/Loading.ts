import { expect, type Page } from '@playwright/test';
import { jdeLocators } from '../../jde/locators';

/** Shell-level waits shared by login and Fast Path; JdeForm also waits inside the iframe. */
export class LoadingPage {
  constructor(protected readonly page: Page) {}

  async waitForIdle() {
    // Hidden and absent both mean idle. Do not click the recorded loading indicator.
    await this.page.locator(jdeLocators.loadingIndicator).waitFor({
      state: 'hidden',
      timeout: 60_000,
    });
  }

  async verifyDashboardLoaded() {
    // URL checks are insufficient because JDE reuses the E1Menu URL on login and home.
    await expect(this.page.locator(jdeLocators.mainMenu)).toBeVisible({ timeout: 60_000 });
    await this.waitForIdle();
  }
}
