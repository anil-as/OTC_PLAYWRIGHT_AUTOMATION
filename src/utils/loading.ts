import { expect, test, type Page, type FrameLocator, type Locator } from '@playwright/test';
import { jde_locators } from '../common/locators';

/** loading checks used by every process, in either browser session. */
export class LoadingPage {
  constructor(protected readonly page: Page) {}

  /** Poll visible shell and application indicators together until both scopes are idle. */
  async wait_for_idle(frame?: FrameLocator) {
    // The broad progress selector includes the recorded floating indicator.
    // Wait on all visible loaders together instead of enumerating each one and
    // checking the same indicator twice. Locators also track replacement nodes.
    const shell_busy = this.page.locator(jde_locators.progress_indicators)
      .or(this.page.getByRole('cell', { name: 'loading...', exact: true }))
      .filter({ visible: true });
    const has_frame = frame && await frame.owner().count() > 0;
    const application_busy = has_frame ? frame.locator(jde_locators.progress_indicators).filter({ visible: true }) : undefined;
    await expect.poll(async () => {
      // Recheck both scopes on each pass: a new shell loader can appear while
      // the application is still busy, after the previous shell loader hid.
      const counts = await Promise.all([shell_busy.count(), application_busy?.count() ?? 0]);
      return counts[0] + counts[1];
    }, { timeout: 60_000, message: 'Wait for all JDE shell and application loading to finish' }).toBe(0);
  }

  /** A missing spinner does not prove that a newly requested form has opened. */
  async wait_for_ready(control: Locator, description: string, frame?: FrameLocator) {
    try {
      await expect(control, description).toBeVisible({ timeout: 60_000 });
      await this.wait_for_idle(frame);
    } catch (error) {
      const title = frame
        ? await frame.locator(jde_locators.form_heading).textContent({ timeout: 2_000 }).catch(() => 'unavailable')
        : 'unavailable';
      const shell_status = await this.page.getByRole('log').allTextContents().catch(() => []);
      console.error(`[JDE] ${description}: form "${title?.replace(/\s+/g, ' ').trim()}"; shell status ${JSON.stringify(shell_status)}.`);
      try {
        await test.info().attach(`${description} - application screen`, {
          body: await this.page.screenshot({ mask: [this.page.locator('input[type="password"]')], timeout: 5_000 }),
          contentType: 'image/png',
        });
        const details = {
          description,
          frames: this.page.frames().map(frame => ({ name: frame.name(), url: frame.url() })),
          shell_status: shell_status,
          application_text: frame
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

  /** Require the dashboard controls before beginning application navigation. */
  async verify_dashboard_loaded() {
    // URL checks are insufficient because JDE reuses the E1Menu URL on login and home.
    await expect(this.page.locator(jde_locators.main_menu)).toBeVisible({ timeout: 60_000 });
    await this.wait_for_idle();
  }
}
