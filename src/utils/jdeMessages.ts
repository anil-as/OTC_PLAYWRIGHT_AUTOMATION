import { expect } from '@playwright/test';
import type { JdeForm } from '../common/form';
import type { Page } from '@playwright/test';
import { jdeLocators } from '../common/locators';

/** Only document-replacement errors are safe to retry as reads, never as submissions. */
export function isJdeNavigationInterruption(error: unknown): boolean {
  return /Execution context was destroyed|Frame was detached|frame was detached/.test(String(error));
}

/** Counts come from JDE's summary, not from counting repeated words in message details. */
export interface JdeMessages {
  errors: number;
  warnings: number;
  text: string;
}

/** Explicit form-scoped exception; all other forms retain error-first handling. */
export interface JdeErrorAllowance {
  description: string;
  matches(messages: JdeMessages): boolean;
}

/** Shared message handling also supports page-level Data Browser popups. */
export type JdeMessageForm = Pick<JdeForm, 'waitForIdle' | 'submitButton' | 'errorAllowance'> & {
  frame: JdeForm['frame'] | Page;
};

/** Error-first submission handling shared by header and detail submission stages. */
export class JdeMessageProcessor {
  constructor(
    private readonly form: JdeMessageForm,
    private readonly onChecked?: (messages: JdeMessages) => Promise<void>,
  ) {}

  /** Read only the visible issue panel; hidden messages from a previous form are ignored. */
  async read(): Promise<JdeMessages> {
    // Read visibility and text in one browser call. A replaced/hidden panel
    // cannot leave us waiting for text from the previous form.
    const capture = () => this.form.frame.locator(jdeLocators.messagePanel).filter({ visible: true })
      .evaluateAll(panels => ({
        ready: document.readyState !== 'loading',
        text: panels.map(panel => (panel as HTMLElement).innerText).join('\n'),
      }));
    let panelText: string | undefined;
    let lastNavigationError: unknown;
    try {
      const snapshot = await capture();
      if (snapshot.ready) panelText = snapshot.text;
    } catch (error) {
      if (!isJdeNavigationInterruption(error)) throw error;
      lastNavigationError = error;
    }
    // Normal reads still take one browser call. Only a replaced/loading document
    // needs this bounded retry; unreadable must never mean "no JDE errors".
    if (panelText === undefined) {
      let failedCheck: { error: unknown } | undefined;
      try {
        await expect.poll(async () => {
          try {
            const snapshot = await capture();
            if (!snapshot.ready) return false;
            panelText = snapshot.text;
            return true;
          } catch (error) {
            if (isJdeNavigationInterruption(error)) {
              lastNavigationError = error;
              return false;
            }
            failedCheck = { error };
            return true;
          }
        }, { timeout: 15_000, intervals: [50, 100, 250, 500], message: 'Wait for a readable JDE message panel after navigation' }).toBe(true);
      } catch (error) {
        throw new Error('JDE message panel remained unreadable during navigation; stopped without repeating the action.', {
          cause: lastNavigationError ?? error,
        });
      }
      if (failedCheck) throw failedCheck.error;
    }
    if (panelText === undefined) throw new Error('JDE message panel could not be read.');
    const text = panelText.replace(/\u00a0/g, ' ').trim();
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
    if (messages.errors > 0 && !this.isAllowedError(messages)) {
      // Keep the complete issue text in console output and the Playwright report.
      const detail = `[JDE] ${context}: ${messages.errors} error(s); aborting.\n${messages.text}`;
      console.error(detail);
      throw new Error(detail);
    }
    // Inspect the current form even without warnings: populated business fields
    // must be captured before a submit/confirmation replaces the order.
    await this.onChecked?.(messages);
    return messages;
  }

  private isAllowedError(messages: JdeMessages): boolean {
    return messages.errors > 0 && this.form.errorAllowance?.matches(messages) === true;
  }

  /**
   * Submit once, then allow at most the initially reported warning count of extra
   * confirmations. completed must inspect a stage-specific destination (e.g. a new
   * Previous Order Number), not just the absence of a loading indicator.
   */
  async submitAndContinue(button: string, completed: () => Promise<boolean>, context: string, description?: string) {
    await this.actionAndContinue(() => this.form.submitButton(button, description), completed, context);
  }

  /** Inquiry actions may finish on the same form; warnings still require confirmation. */
  async checkAction(action: () => Promise<unknown>, context: string) {
    await this.actionAndContinue(action, async () => {
      const messages = await this.read();
      return messages.warnings === 0 && messages.errors === 0;
    }, context);
  }

  /** The caller supplies the appropriate button, link, Enter key or client-side dialog action. */
  async actionAndContinue(action: () => Promise<unknown>, completed: () => Promise<boolean>, context: string) {
    await this.submitAndWait(action, completed, context);
    let allowedConfirmations: number | undefined;
    let confirmations = 0;
    let allowedErrorSeen = false;

    for (;;) {
      const messages = await this.abortOnErrors(context);
      // Do not submit again once JDE has advanced, even if warnings were reported
      // by the previous screen. This avoids creating another sales order.
      if (await completed()) return;
      // Freeze the retry budget once; a persistent warning must not replenish it.
      const allowedError = this.isAllowedError(messages);
      const requiresConfirmation = messages.warnings > 0 || allowedError;
      // The explicit exception permits one extra confirmation of that error.
      // It cannot replenish the budget if the same error persists.
      allowedConfirmations ??= messages.warnings;
      if (allowedError && !allowedErrorSeen) {
        allowedConfirmations++;
        allowedErrorSeen = true;
      }
      if (!requiresConfirmation || confirmations >= allowedConfirmations) {
        // JDE can retain the acknowledged warning while replacing the form. The
        // POST response and hidden spinner do not prove that rendering finished.
        // Wait for the destination without issuing another business submission.
        if (requiresConfirmation && await this.waitForAcknowledgedResult(completed, context)) return;
        const detail = `[JDE] ${context}: ${allowedError ? 'allowed error remains' : 'warnings remain'} after ${confirmations} confirmation(s); aborting.\n${messages.text}`;
        console.error(detail);
        throw new Error(detail);
      }
      confirmations++;
      const issue = allowedError ? `allowed ${this.form.errorAllowance!.description}` : `${messages.warnings} warning(s)`;
      console.warn(`[JDE] ${context}: ${issue}; confirming ${confirmations}/${allowedConfirmations}.\n${messages.text}`);
      // Recheck after each response and loading cycle. A new error always wins
      // over warnings, and an unchanged warning cannot cause an endless loop.
      await this.submitAndWait(action, completed, context);
    }
  }

  private async waitForAcknowledgedResult(completed: () => Promise<boolean>, context: string): Promise<boolean> {
    console.info(`[JDE] ${context}: issue confirmed; waiting for the destination without resubmitting.`);
    let failedCheck: { error: unknown } | undefined;
    try {
      await expect.poll(async () => {
        try {
          await this.abortOnErrors(context);
          return await completed();
        } catch (error) {
          failedCheck = { error };
          return true;
        }
      }, { timeout: 15_000, message: `Wait for JDE ${context} after warning confirmation` }).toBe(true);
    } catch (error) {
      if (failedCheck) throw failedCheck.error;
      // A persistent warning is still a failure; it never increases the click budget.
      return false;
    }
    if (failedCheck) throw failedCheck.error;
    return true;
  }

  private async submitAndWait(action: () => Promise<unknown>, completed: () => Promise<boolean>, context: string) {
    await this.form.waitForIdle();
    await this.abortOnErrors(context);
    let failedCheck: { error: unknown } | undefined;
    try {
      await action();
      await this.form.waitForIdle();
      // HTTP completion alone does not prove JDE finished updating the DOM. Wait
      // for an error, the destination screen, or a warning requiring confirmation.
      await expect.poll(async () => {
        // Preserve error-first handling without expect.poll retrying a business
        // error or a failed hold capture until the polling timeout expires.
        let messages: JdeMessages;
        try {
          messages = await this.abortOnErrors(context);
        } catch (error) {
          failedCheck = { error };
          return true;
        }
        if (await completed()) return true;
        // Field-exit validation can show warnings before the first submit. JDE
        // may retain exactly the same panel after that response. Do not require
        // a text mutation: the completed response/loading cycle is the boundary,
        // and actionAndContinue limits confirmations to the initial warning count.
        return messages.warnings > 0 || this.isAllowedError(messages);
      }, { timeout: 45_000, message: `Wait for JDE ${context} result` }).toBe(true);
      if (failedCheck) throw failedCheck.error;
    } catch (error) {
      const title = await this.form.frame.locator(jdeLocators.formHeading).textContent({ timeout: 2_000 }).catch(() => 'unavailable');
      console.error(`[JDE] ${context}: stopped on form "${title?.replace(/\s+/g, ' ').trim()}".`);
      throw error;
    }
  }
}
