import { expect } from '@playwright/test';
import { JdeForm } from '../jde/form';
import { jdeLocators } from '../jde/locators';

/** Counts come from JDE's summary, not from counting repeated words in message details. */
export interface JdeMessages {
  errors: number;
  warnings: number;
  text: string;
}

/** Error-first submission handling shared by header and detail submission stages. */
export class JdeMessageProcessor {
  constructor(private readonly form: JdeForm) {}

  /** Read only the visible issue panel; hidden messages from a previous form are ignored. */
  async read(): Promise<JdeMessages> {
    const panel = this.form.frame.locator(jdeLocators.messagePanel);
    if (!(await panel.isVisible())) return { errors: 0, warnings: 0, text: '' };
    const text = (await panel.innerText()).replace(/\u00a0/g, ' ').trim();
    // Normalize non-breaking spaces used by JDE before parsing singular/plural counts.
    if (!text) return { errors: 0, warnings: 0, text: '' };
    const counts = text.match(/This form has\s+(\d+)\s+Errors?\s+(?:and\s+)?(\d+)\s+Warnings?/i);
    if (!counts) {
      // Unknown panel formats must stop the flow rather than be treated as success.
      console.error(`[JDE] Unrecognized message panel; aborting.\n${text}`);
      throw new Error(`Unrecognized JDE message panel: ${text}`);
    }
    return { errors: Number(counts[1]), warnings: Number(counts[2]), text };
  }

  /** Throwing propagates to Playwright and prevents later workflow actions from running. */
  async abortOnErrors(context: string): Promise<JdeMessages> {
    const messages = await this.read();
    if (messages.errors > 0) {
      // Keep the complete issue text in console output and the Playwright report.
      const detail = `[JDE] ${context}: ${messages.errors} error(s); aborting.\n${messages.text}`;
      console.error(detail);
      throw new Error(detail);
    }
    return messages;
  }

  /**
   * Submit once, then allow at most the initially reported warning count of extra
   * confirmations. completed must inspect a stage-specific destination (e.g. a new
   * Previous Order Number), not just the absence of a loading indicator.
   */
  async submitAndContinue(button: string, completed: () => Promise<boolean>, context: string, description?: string) {
    await this.submitAndWait(button, completed, context, description);
    let allowedConfirmations: number | undefined;
    let confirmations = 0;

    for (;;) {
      const messages = await this.abortOnErrors(context);
      // Do not submit again once JDE has advanced, even if warnings were reported
      // by the previous screen. This avoids creating another sales order.
      if (await completed()) return;
      // Freeze the retry budget once; a persistent warning must not replenish it.
      allowedConfirmations ??= messages.warnings;
      if (messages.warnings === 0 || confirmations >= allowedConfirmations) {
        const detail = `[JDE] ${context}: warnings remain after ${confirmations} confirmation(s); aborting.\n${messages.text}`;
        console.error(detail);
        throw new Error(detail);
      }
      confirmations++;
      console.warn(`[JDE] ${context}: ${messages.warnings} warning(s); confirming ${confirmations}/${allowedConfirmations}.\n${messages.text}`);
      // Recheck after each response and loading cycle. A new error always wins
      // over warnings, and an unchanged warning cannot cause an endless loop.
      await this.submitAndWait(button, completed, context, description);
    }
  }

  private async submitAndWait(button: string, completed: () => Promise<boolean>, context: string, description?: string) {
    const before = await this.abortOnErrors(context);
    // Retain the actual summary node: identical warning text can be rendered
    // again after a response, but the previous node must not be read as a result.
    const previousSummary = before.warnings > 0
      ? await this.form.frame.locator(`${jdeLocators.messagePanel} .errorTitle`).elementHandle()
      : null;
    try {
      await this.form.submitButton(button, description);
      // HTTP completion alone does not prove JDE finished updating the DOM. Wait
      // for an error, the destination screen, or a genuinely refreshed warning.
      await expect.poll(async () => {
        await this.form.waitForIdle();
        const messages = await this.read();
        if (messages.errors > 0 || await completed()) return true;
        if (messages.warnings === 0) return false;
        if (before.warnings === 0 || messages.text !== before.text) return true;
        return previousSummary !== null &&
          // A detached node (or a replaced frame context) means the old summary is gone.
          !(await previousSummary.evaluate(node => node.isConnected).catch(() => false));
      }, { timeout: 45_000, message: `Wait for refreshed JDE ${context} result` }).toBe(true);
    } finally {
      // Element handles are intentionally used only to detect this DOM replacement.
      await previousSummary?.dispose();
    }
  }
}
