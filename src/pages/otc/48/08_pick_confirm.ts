// File role: Implements JDE page interactions for the OTC48 process in 08_pick_confirm.ts.

import { expect, type Page } from '@playwright/test';
import { otc48_config } from '../../../config/otc/48.config';
import { JdeForm } from '../../../common/form';
import { pick_confirm_locators } from '../../../common/locators';
import { FastpathPage } from '../../../utils/fastpath';
import { JdeMessageProcessor } from '../../../utils/jde_messages';

export interface PickConfirmResult {
  order_number: string;
  order_type: string;
  confirmation_batches: number;
  all_picks_confirmed: true;
}

/** P4205: confirm each returned group, then Find again until no pending picks remain. */
export class PickConfirmPage {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  private application_open = false;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  /** Locate fetched data rows separately from the select-all header. */
  private pending_rows() {
    // Scope to JDE data rows so Select All, layout tables and totals cannot
    // masquerade as pending records. Checkbox names may be empty until focused.
    return this.form.frame.locator(pick_confirm_locators.data_rows)
      .filter({ has: this.form.frame.locator(pick_confirm_locators.row_selectors) })
      .filter({ visible: true });
  }

  /** Recognize the order inquiry rather than an intermediate confirmation form. */
  private async is_inquiry() {
    return await this.form.frame.getByRole('button', { name: 'Find (Ctrl+Alt+I)', exact: true }).isVisible()
      && await this.form.frame.getByRole('button', { name: 'Select (Ctrl+Alt+S)', exact: true }).isVisible()
      && !(await this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true }).isVisible())
      && await this.form.is_field_visible('Order Number');
  }

  /** Find the current order and type; require an advanced batch or explicit empty result. */
  private async find_pending(order_number: string, order_type: string, previous_batch?: string) {
    // Some versions reset inquiry filters after a confirmation. Re-read them
    // before each Find so subsequent batches stay scoped to this order.
    for (const [name, value] of [['Order Number', order_number], ['Order Type', order_type]]) {
      if ((await this.form.form_field(name).inputValue()).trim() !== value) await this.form.fill_field(name, value);
      await this.form.verify_field_value(name, value);
    }
    await this.messages.check_action(() => this.form.submit_button('Find (Ctrl+Alt+I)'), 'find pending pick confirmations');
    let result: { empty: boolean; fingerprint: string } | undefined;
    let failed: { error: unknown } | undefined;
    try {
      await expect.poll(async () => {
        try {
          await this.messages.abort_on_errors('read pending pick confirmations');
          const rows = await this.pending_rows().evaluateAll(rows => rows.map(row => ({
            text: (row as HTMLElement).innerText.replace(/\s+/g, ' ').trim(),
            values: Array.from(row.querySelectorAll<HTMLInputElement>('input:not([type="checkbox"]):not([type="radio"])'))
              .map(input => input.value.trim()),
          })));
          if (rows.length) {
            const fingerprint = JSON.stringify(rows);
            // A stale Find response must not cause another confirmation of
            // the same group. Wait for changed results instead of resubmitting.
            if (fingerprint === previous_batch) return false;
            result = { empty: false, fingerprint };
            return true;
          }
          const empty = this.form.frame.getByText(pick_confirm_locators.empty_results).filter({ visible: true });
          if (await empty.count() === 0) return false;
          result = { empty: true, fingerprint: '' };
          return true;
        } catch (error) {
          failed = { error };
          return true;
        }
      }, { timeout: 30_000, message: 'Wait for fresh pending pick rows or an explicit empty result' }).toBe(true);
    } catch (error) {
      throw new Error(`Pick Confirm for order ${order_number}: no fresh inquiry result; the previous group will not be submitted again.`, { cause: error });
    }
    if (failed) throw failed.error;
    return result!;
  }

  /** Confirm fetched groups until Find explicitly returns no records, without replaying a saved group. */
  async confirm(order_number: string, order_type: string = otc48_config.pick_confirm.order_type, close_after = true): Promise<PickConfirmResult> {
    order_number = order_number.trim(); order_type = order_type.trim();
    if (!/^\d+$/.test(order_number) || !/^[A-Za-z0-9]+$/.test(order_type)) {
      throw new Error('Pick Confirm requires the current numeric order number and an order type.');
    }
    const { application, version, max_confirmation_batches: max_confirmation_batches } = otc48_config.pick_confirm;
    if (!this.application_open) {
      await new FastpathPage(this.page).navigate_to(`${application} ${version}`, this.form.form_field('Order Number'));
      this.application_open = true;
    }
    await this.form.wait_for_idle();
    await this.messages.abort_on_errors('prepare Pick Confirm inquiry');
    await expect.poll(() => this.is_inquiry(), { timeout: 60_000, message: 'Wait for the Pick Confirm inquiry' }).toBe(true);
    // JDE renames the checked control to "Clear all fetched records".
    // Match both states so verification survives the selection response.
    const select_all = this.form.frame.getByRole('checkbox', { name: pick_confirm_locators.select_all_records });
    const ok = this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true });
    let confirmation_batches = 0;
    let previous_batch: string | undefined;
    for (;;) {
      const batch = await this.find_pending(order_number, order_type, previous_batch);
      if (batch.empty) break;
      if (confirmation_batches >= max_confirmation_batches) {
        throw new Error(`Pick Confirm for order ${order_number} still has pending rows after ${confirmation_batches} batches.`);
      }
      // Select opens one returned group; its own Select All confirms all of
      // that group's lines. Subsequent Find queries discover any other groups.
      await this.form.act(() => this.pending_rows().first().click());
      await this.messages.submit_and_continue('Select (Ctrl+Alt+S)', async () =>
        await ok.isVisible() && await select_all.isVisible() && !(await this.is_inquiry()), 'open pick confirmation');
      await this.form.act(() => select_all.check());
      await expect(select_all).toBeChecked();
      let selection_failure: { error: unknown } | undefined;
      await expect.poll(async () => {
        try {
          await this.messages.abort_on_errors('verify selected pick lines');
          const selected = await this.pending_rows().getByRole('checkbox').evaluateAll(inputs =>
            inputs.map(input => (input as HTMLInputElement).checked));
          return selected.length > 0 && selected.every(Boolean);
        } catch (error) {
          selection_failure = { error };
          return true;
        }
      }, { timeout: 15_000, message: 'Verify every fetched pick line is selected before OK' }).toBe(true);
      if (selection_failure) throw selection_failure.error;
      await this.messages.submit_and_continue('OK (Ctrl+Alt+O)', () => this.is_inquiry(), 'confirm picked lines');
      confirmation_batches++;
      previous_batch = batch.fingerprint;
      console.info(`[Pick Confirm] Order ${order_number}: confirmed batch ${confirmation_batches}; finding remaining rows.`);
    }
    // Only an explicit zero-result Find completes this process, including when
    // the order had no pending picks on entry. Never use a fixed repeat count.
    if (close_after) {
      await this.form.close_application(this.form.form_field('Order Number'));
      this.application_open = false;
    }
    console.info(`[Pick Confirm] Order ${order_number}: no pending rows; application ${close_after ? 'closed' : 'kept open for the next order'}.`);
    return { order_number: order_number, order_type: order_type, confirmation_batches: confirmation_batches, all_picks_confirmed: true };
  }
}
