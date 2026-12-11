import { expect, test, type Page, type FrameLocator, type Locator } from '@playwright/test';
import { jdeLocators } from '../common/locators';

/** Loading checks used by every process, in either browser session. */
export class LoadingPage {
  constructor(protected readonly page: Page) {}

  async waitForIdle(frame?: FrameLocator) {
    // The broad progress selector includes the recorded floating indicator.
    // Wait on all visible loaders together instead of enumerating each one and
    // checking the same indicator twice. Locators also track replacement nodes.
    const shellBusy = this.page.locator(jdeLocators.progressIndicators)
      .or(this.page.getByRole('cell', { name: 'Loading...', exact: true }))
      .filter({ visible: true });
    const hasFrame = frame && await frame.owner().count() > 0;
    const applicationBusy = hasFrame ? frame.locator(jdeLocators.progressIndicators).filter({ visible: true }) : undefined;
    await expect.poll(async () => {
      // Recheck both scopes on each pass: a new shell loader can appear while
      // the application is still busy, after the previous shell loader hid.
      const counts = await Promise.all([shellBusy.count(), applicationBusy?.count() ?? 0]);
      return counts[0] + counts[1];
    }, { timeout: 60_000, message: 'Wait for all JDE shell and application loading to finish' }).toBe(0);
  }

  /** A missing spinner does not prove that a newly requested form has opened. */
  async waitForReady(control: Locator, description: string, frame?: FrameLocator) {
    try {
      await expect(control, description).toBeVisible({ timeout: 60_000 });
      await this.waitForIdle(frame);
    } catch (error) {
      const title = frame
        ? await frame.locator(jdeLocators.formHeading).textContent({ timeout: 2_000 }).catch(() => 'unavailable')
        : 'unavailable';
      const shellStatus = await this.page.getByRole('log').allTextContents().catch(() => []);
      console.error(`[JDE] ${description}: form "${title?.replace(/\s+/g, ' ').trim()}"; shell status ${JSON.stringify(shellStatus)}.`);
      try {
        await test.info().attach(`${description} - application screen`, {
          body: await this.page.screenshot({ mask: [this.page.locator('input[type="password"]')], timeout: 5_000 }),
          contentType: 'image/png',
        });
        const details = {
          description,
          frames: this.page.frames().map(frame => ({ name: frame.name(), url: frame.url() })),
          shellStatus,
          applicationText: frame
            ? await frame.locator('body').innerText({ timeout: 2_000 }).catch(() => 'Application frame unavailable')
            : 'No application frame supplied',
        };
        await test.info().attach(`${description} - application details`, {
          body: JSON.stringify(details, null, 2), contentType: 'application/json',
        });
      } catch {
        // Preserve the original navigation failure if diagnostics cannot be captured.
      }
      throw error;
    }
  }

  async verifyDashboardLoaded() {
    // URL checks are insufficient because JDE reuses the E1Menu URL on login and home.
    await expect(this.page.locator(jdeLocators.mainMenu)).toBeVisible({ timeout: 60_000 });
    await this.waitForIdle();
  }
}
