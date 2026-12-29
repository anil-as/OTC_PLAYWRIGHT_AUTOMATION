// File role: Provides shared workflow utility behavior in lot_hold_removal.ts.

import { expect, type Page } from '@playwright/test';
import { JdeForm } from '../common/form';
import { FastpathPage } from './fastpath';
import { JdeMessageProcessor } from './jde_messages';
import type { LotRequirement } from './lot_preparation';
import { otc48_config } from '../config/otc/48.config';

/** P4108 clears holds for existing held lots and lots created during preparation. */
export class LotHoldRemoval {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  private readonly cleared_lots = new Set<string>();
  constructor(private readonly page: Page, private readonly session_label = 'Third Session') {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  /** Clear a single lot hold through the batched removal path. */
  async remove(requirement: LotRequirement) {
    await this.remove_many([requirement]);
  }

  /** Reuse P4108 across unique lots and notify readiness only after each successful save. */
  async remove_many(requirements: readonly LotRequirement[], on_removed?: (requirement: LotRequirement) => void) {
    const pending = new Map<string, LotRequirement>();
    for (const requirement of requirements) {
      const key = JSON.stringify([requirement.item_number.trim(), requirement.branch_plant.trim(), requirement.lot_number.trim()]);
      if (!this.cleared_lots.has(key)) pending.set(key, requirement);
      else on_removed?.(requirement);
    }
    if (!pending.size) return;
    const lot = this.form.frame.locator('input[name="0_9"]');
    await new FastpathPage(this.page).navigate_to(otc48_config.session_preparation.lot_hold_removal.application, lot);
    for (const [key, requirement] of pending) {
      await this.remove_open_application(requirement);
      this.cleared_lots.add(key);
      on_removed?.(requirement);
    }
    await this.form.close_application(lot);
  }

  /** Save the blank hold code, handling Location Lot Status Update as a separate destination. */
  private async remove_open_application(requirement: LotRequirement) {
    const lot = this.form.frame.locator('input[name="0_9"]');
    await this.form.fill_control(lot, requirement.lot_number);
    await this.form.fill_field('Item Number', requirement.item_number);
    await this.form.fill_control(this.form.frame.locator('input[name="0_7"]'), requirement.branch_plant);
    await this.messages.check_action(() => this.form.submit_button('Find (Ctrl+Alt+I)'), 'find lot for hold removal');
    await this.messages.action_and_continue(() => this.form.submit_link(requirement.item_number),
      () => this.form.is_field_visible('Lot Status Code'), 'open lot revisions');
    await this.form.verify_field_visible('Lot Status Code');
    await this.form.fill_field('Lot Status Code', '');
    await this.form.verify_field_value('Lot Status Code', '');
    const location_update = async () => await this.form.read_form_title() === 'Location Lot Status Update';
    const inquiry_returned = async () => !(await this.form.is_field_visible('Lot Status Code'))
      && !(await location_update()) && await lot.isVisible();
    await this.messages.submit_and_continue('OK (Ctrl+Alt+O)', async () =>
      await location_update() || await inquiry_returned(), 'remove lot hold');
    // Clearing the lot master can open W4108C instead of returning to inquiry.
    // Its OK is a separate submission, not a warning retry of the master form.
    if (await location_update()) {
      await this.form.act(() => this.form.frame.locator('#formHeading').click());
      await this.messages.submit_and_continue('OK (Ctrl+Alt+O)', async () =>
        !(await location_update()) && (await inquiry_returned() || await this.form.is_field_visible('Lot Status Code')),
      'save location lot status update');
      // Some versions return to Lot Revisions; leave that saved form via Cancel.
      if (await this.form.is_field_visible('Lot Status Code')) {
        await this.form.verify_field_value('Lot Status Code', '');
        await this.form.cancel_form(lot, 'Return after saving location lot status update');
      }
    }
    await expect(lot).toBeVisible();
    console.info(`[${this.session_label}] Cleared hold status for lot ${requirement.lot_number}, item ${requirement.item_number}.`);
  }
}
