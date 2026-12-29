// File role: Implements JDE page interactions for the OTC48 process in 07_trailer_seal.ts.

import { expect, type Page } from '@playwright/test';
import { otc48_config, type TrailerSealInput } from '../../../config/otc/48.config';
import { JdeForm } from '../../../common/form';
import { FastpathPage } from '../../../utils/fastpath';
import { JdeMessageProcessor, is_jde_navigation_interruption } from '../../../utils/jde_messages';
import { jde_locators } from '../../../common/locators';

export interface TrailerSealResult extends TrailerSealInput {
  load_number: string;
  save_submitted: true;
}

/** Add trailer/seal information for the approved load in the current main session. */
export class TrailerSealPage {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  /** Wait for Seals Revision, enter trailer/seal data and save once to the inquiry destination. */
  async add(load_number: string, input: TrailerSealInput): Promise<TrailerSealResult> {
    if (!/^\d+$/.test(load_number)) throw new Error('A current load number is required for trailer/seal information.');
    const trailer_id = input.trailer_id.trim();
    const seal_number = input.seal_number.trim();
    if (!trailer_id || !seal_number) throw new Error('Trailer ID and seal number are required.');
    const { application, version } = otc48_config.trailer_seal;
    const add = this.form.frame.getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true });
    await new FastpathPage(this.page).navigate_to(`${application} ${version}`, add);
    await this.messages.submit_and_continue('Add (Ctrl+Alt+A)',
      async () => /^Seals Revision$/i.test(await this.form.read_form_title())
        && await this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true }).isVisible()
        && await this.form.is_field_visible('Load Number') && await this.form.is_field_visible('Trailer ID'),
      'open trailer/seal entry');
    await this.form.verify_field_visible('Trailer ID');
    await this.form.fill_field('Load Number', load_number);
    await this.form.fill_field('Trailer ID', trailer_id);
    await this.form.verify_field_value('Load Number', load_number);
    await this.form.verify_field_value('Trailer ID', trailer_id);

    // The recording exposes one grid editor without an accessible field name.
    // Never choose first() if a changed screen exposes several JSTextfield inputs.
    const seal = this.form.frame.locator('.JSTextfield');
    await expect(seal, 'Find exactly one recorded seal editor').toHaveCount(1);
    await this.form.act(async () => {
      await seal.click();
      await seal.fill(seal_number);
      await expect(seal).toHaveValue(seal_number);
      // Commit the grid editor before submitting the form.
      await seal.press('Tab');
    });
    const load = this.form.form_field('Load Number');
    const trailer = this.form.form_field('Trailer ID');
    await this.messages.submit_and_continue('OK (Ctrl+Alt+O)', async () => {
      // JDE may close the application, return to the inquiry or present a blank entry.
      if (await this.application_closed()) return true;
      if (await add.isVisible()) return true;
      if (/^Work With Seals$/i.test(await this.form.read_form_title())
        && await this.form.frame.locator('.JSTextfield:visible').count() === 0) return true;
      return await load.isVisible() && await trailer.isVisible()
        && (await load.inputValue()).trim() === '' && (await trailer.inputValue()).trim() === '';
    }, 'save trailer/seal information');
    const result: TrailerSealResult = { load_number: load_number, trailer_id: trailer_id, seal_number: seal_number, save_submitted: true };
    console.info(`[Trailer/Seal] Saved trailer ${trailer_id} and seal ${seal_number} for load ${load_number}.`);
    await this.finish_entry();
    return result;
  }

  /** Recognize application closure without relying on cached form controls. */
  private async application_closed() {
    try {
      // Inspect the actual frame without waiting for an application iframe that JDE
      // may have removed while returning Home. A visible shell alone is insufficient.
      const frame = this.page.frames().find(frame => frame.name() === 'e1menuAppIframe');
      if (!frame) return true;
      const heading = (await frame.locator(jde_locators.form_heading).allTextContents()).join('').trim();
      return !heading
        && !(await frame.getByRole('textbox', { name: 'Trailer ID', exact: true })
          .and(frame.locator(jde_locators.form_text_field)).isVisible())
        && !(await frame.getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true }).isVisible());
    } catch (error) {
      // A document replacement is unreadable, not proof of closure or save
      // failure. The bounded destination poll reads again without replaying OK.
      if (is_jde_navigation_interruption(error)) return false;
      throw error;
    }
  }

  /** Require the post-save Work With Seals inquiry before closing the application. */
  private async finish_entry() {
    const close = this.form.frame.getByRole('button', { name: 'Close (Ctrl+Alt+L)', exact: true });
    await expect.poll(async () => {
      if (await this.application_closed()) return 'closed';
      if (await close.isVisible()) return 'close';
      return 'transition';
    }, { timeout: 15_000, message: 'Wait for trailer/seal exit or Close control' }).not.toBe('transition');
    if (await this.application_closed()) {
      console.info('[Trailer/Seal] Application already closed after saving.');
      return;
    }
    await this.form.close_application(this.form.frame.locator(jde_locators.form_heading));
    await expect.poll(() => this.application_closed(), {
      timeout: 15_000, message: 'Verify trailer/seal application controls disappeared after Close',
    }).toBe(true);
    console.info('[Trailer/Seal] Application closed using the shared Close method.');
  }
}
