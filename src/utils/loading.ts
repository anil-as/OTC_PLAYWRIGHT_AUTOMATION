// File role: Provides shared workflow utility behavior in loading.ts.

import { expect, test, type Page, type FrameLocator, type Locator } from '@playwright/test';
import { jde_locators } from '../common/locators';
import { is_jde_navigation_interruption } from './jde_messages';

/** loading checks used by every process, in either browser session. */
// Shared: Yes — all JDE pages should use the aggregated loading checks here.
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
    // Keep a live FrameLocator and resolve its owner on each pass. JDE may
    // replace the iframe while this method is polling a form transition.
    try {
      await expect.poll(async () => {
        // Recheck both scopes on each pass: a new shell loader can appear while
        // the application is still busy, after the previous shell loader hid.
        try {
          const owner = frame ? frame.owner() : undefined;
          const has_frame = owner ? await owner.count() > 0 : false;
          const [shell_count, application_count] = await Promise.all([
            shell_busy.count(),
            has_frame && frame ? frame.locator(jde_locators.progress_indicators).filter({ visible: true }).count() : 0,
          ]);
          return shell_count + application_count;
        } catch (error) {
          // Only document/frame replacement is transient. Other Playwright or
          // browser errors must retain their original failure semantics.
          if (is_jde_navigation_interruption(error)) return undefined;
          throw error;
        }
      }, { timeout: 60_000, message: 'Wait for all JDE shell and application loading to finish' }).toBe(0);
    } catch (error) {
      if (error instanceof Error && error.message.includes('Wait for all JDE shell and application loading to finish')) {
        // Diagnostics must not extend the wait indefinitely or replace its original failure.
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const diagnostics = await Promise.race([
            this.read_loading_diagnostics(frame),
            new Promise(resolve => { timer = setTimeout(() => resolve({ unavailable: 'Diagnostic deadline exceeded' }), 2_000); }),
          ]);
          console.error('[JDE Loading] ' + JSON.stringify(diagnostics));
        } catch { console.error('[JDE Loading] Indicator diagnostics unavailable.'); }
        finally { if (timer) clearTimeout(timer); }
      }
      throw error;
    }
  }

  /** Read at most ten visible indicator geometries per scope; exclude text, values, URLs and user attributes. */
  async read_loading_diagnostics(frame?: FrameLocator) {
    const snapshot = async (indicators: Locator) => indicators.filter({ visible: true }).evaluateAll(elements => ({
      count: elements.length,
      indicators: elements.slice(0, 10).map(element => {
        const box = element.getBoundingClientRect();
        return { tag: element.tagName.toLowerCase(), progress_indicator: element.classList.contains('af_progressIndicator_indeterminate'),
          x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
      }),
    }));
    const shell = this.page.locator(jde_locators.progress_indicators)
      .or(this.page.getByRole('cell', { name: 'loading...', exact: true }));
    const [shell_state, application_state] = await Promise.all([
      snapshot(shell),
      frame && await frame.owner().count() > 0 ? snapshot(frame.locator(jde_locators.progress_indicators)) : null,
    ]);
    return { shell: shell_state, application: application_state };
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
