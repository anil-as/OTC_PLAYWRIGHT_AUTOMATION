import { expect, type Page } from '@playwright/test';
import { jdeLocators } from './locators';

/** Common controls inside JDE's application iframe. Keep screen-specific sequences in pages. */
export class JdeForm {
  readonly frame;

  constructor(private readonly page: Page) {
    // A FrameLocator resolves the current iframe again after JDE replaces a form.
    this.frame = page.frameLocator(jdeLocators.applicationFrame);
  }

  /** Wait for both shell and application progress indicators; never click an overlay. */
  async waitForIdle() {
    await this.page.locator(jdeLocators.loadingIndicator).waitFor({ state: 'hidden', timeout: 60_000 });
    await this.frame.locator(jdeLocators.loadingIndicator).waitFor({ state: 'hidden', timeout: 60_000 });
    for (const indicator of await this.frame.locator('.af_progressIndicator_indeterminate').all()) {
      // Some subforms use their own indicator instead of the shell's floating layer.
      await indicator.waitFor({ state: 'hidden', timeout: 60_000 });
    }
  }

  async clickButton(name: string) {
    await this.waitForIdle();
    await this.frame.getByRole('button', { name, exact: true }).click();
    await this.waitForIdle();
  }

  /** Submit a server-backed action. The message processor checks the resulting UI separately. */
  async submitButton(name: string, description?: string) {
    await this.waitForIdle();
    // Arm the response listener before clicking so a fast response cannot be missed.
    // E1VirtualClient is the action endpoint observed in the recorded environment.
    const [response] = await Promise.all([
      this.page.waitForResponse(response =>
        response.request().method() === 'POST' && response.url().includes('/jde/E1VirtualClient.mafService'),
      { timeout: 30_000 }),
      // A shortcut description distinguishes duplicated top/bottom submit buttons.
      this.frame.getByRole('button', { name, description, exact: true }).click(),
    ]);
    if (!response.ok()) throw new Error(`JDE submit "${name}" returned HTTP ${response.status()}.`);
    const failure = await response.finished();
    if (failure) throw failure;
    await this.waitForIdle();
  }

  async fillField(name: string, value: string) {
    const field = this.formField(name);
    await this.waitForIdle();
    await field.fill(value);
    // JDE runs field-exit validation and dependent-field updates when focus leaves.
    await field.press('Tab');
    await this.waitForIdle();
  }

  async verifyFieldVisible(name: string) {
    // Use a field unique to the destination form to wait for an actual screen transition.
    await expect(this.formField(name)).toBeVisible({ timeout: 60_000 });
  }

  async readField(name: string) {
    await this.verifyFieldVisible(name);
    // JDE pads fields such as business units; callers should receive the usable value.
    return (await this.formField(name).inputValue()).trim();
  }

  async isFieldVisible(name: string) {
    // This is a snapshot probe for polling callbacks, rather than a wait/assertion.
    return this.formField(name).isVisible();
  }

  private formField(name: string) {
    // JDE query-by-example inputs can share the header field's accessible name.
    // Excluding qbe inputs preserves strict matching without choosing an arbitrary first match.
    return this.frame.getByRole('textbox', { name, exact: true })
      .and(this.frame.locator(jdeLocators.formTextField));
  }
}
