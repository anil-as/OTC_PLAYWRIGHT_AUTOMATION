import { expect, type Page } from '@playwright/test';
import { otc48Config, type TrailerSealInput } from '../../../config/OTC/48.config';
import { JdeForm } from '../../../common/form';
import { FastpathPage } from '../../../utils/Fastpath';
import { JdeMessageProcessor, isJdeNavigationInterruption } from '../../../utils/jdeMessages';
import { jdeLocators } from '../../../common/locators';

export interface TrailerSealResult extends TrailerSealInput {
  loadNumber: string;
  saveSubmitted: true;
}

/** Add trailer/seal information for the approved load in the current main session. */
export class TrailerSealPage {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  async add(loadNumber: string, input: TrailerSealInput): Promise<TrailerSealResult> {
    if (!/^\d+$/.test(loadNumber)) throw new Error('A current load number is required for trailer/seal information.');
    const trailerId = input.trailerId.trim();
    const sealNumber = input.sealNumber.trim();
    if (!trailerId || !sealNumber) throw new Error('Trailer ID and seal number are required.');
    const { application, version } = otc48Config.trailerSeal;
    const add = this.form.frame.getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true });
    await new FastpathPage(this.page).navigateTo(`${application} ${version}`, add);
    await this.messages.submitAndContinue('Add (Ctrl+Alt+A)',
      async () => /^Seals Revision$/i.test(await this.form.readFormTitle())
        && await this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true }).isVisible()
        && await this.form.isFieldVisible('Load Number') && await this.form.isFieldVisible('Trailer ID'),
      'open trailer/seal entry');
    await this.form.verifyFieldVisible('Trailer ID');
    await this.form.fillField('Load Number', loadNumber);
    await this.form.fillField('Trailer ID', trailerId);
    await this.form.verifyFieldValue('Load Number', loadNumber);
    await this.form.verifyFieldValue('Trailer ID', trailerId);

    // The recording exposes one grid editor without an accessible field name.
    // Never choose first() if a changed screen exposes several JSTextfield inputs.
    const seal = this.form.frame.locator('.JSTextfield');
    await expect(seal, 'Find exactly one recorded seal editor').toHaveCount(1);
    await this.form.act(async () => {
      await seal.click();
      await seal.fill(sealNumber);
      await expect(seal).toHaveValue(sealNumber);
      // Commit the grid editor before submitting the form.
      await seal.press('Tab');
    });
    const load = this.form.formField('Load Number');
    const trailer = this.form.formField('Trailer ID');
    await this.messages.submitAndContinue('OK (Ctrl+Alt+O)', async () => {
      // JDE may close the application, return to the inquiry or present a blank entry.
      if (await this.applicationClosed()) return true;
      if (await add.isVisible()) return true;
      if (/^Work With Seals$/i.test(await this.form.readFormTitle())
        && await this.form.frame.locator('.JSTextfield:visible').count() === 0) return true;
      return await load.isVisible() && await trailer.isVisible()
        && (await load.inputValue()).trim() === '' && (await trailer.inputValue()).trim() === '';
    }, 'save trailer/seal information');
    const result: TrailerSealResult = { loadNumber, trailerId, sealNumber, saveSubmitted: true };
    console.info(`[Trailer/Seal] Saved trailer ${trailerId} and seal ${sealNumber} for load ${loadNumber}.`);
    await this.finishEntry();
    return result;
  }

  private async applicationClosed() {
    try {
      // Inspect the actual frame without waiting for an application iframe that JDE
      // may have removed while returning Home. A visible shell alone is insufficient.
      const frame = this.page.frames().find(frame => frame.name() === 'e1menuAppIframe');
      if (!frame) return true;
      const heading = (await frame.locator(jdeLocators.formHeading).allTextContents()).join('').trim();
      return !heading
        && !(await frame.getByRole('textbox', { name: 'Trailer ID', exact: true })
          .and(frame.locator(jdeLocators.formTextField)).isVisible())
        && !(await frame.getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true }).isVisible());
    } catch (error) {
      // A document replacement is unreadable, not proof of closure or save
      // failure. The bounded destination poll reads again without replaying OK.
      if (isJdeNavigationInterruption(error)) return false;
      throw error;
    }
  }

  private async finishEntry() {
    const close = this.form.frame.getByRole('button', { name: 'Close (Ctrl+Alt+L)', exact: true });
    await expect.poll(async () => {
      if (await this.applicationClosed()) return 'closed';
      if (await close.isVisible()) return 'close';
      return 'transition';
    }, { timeout: 15_000, message: 'Wait for trailer/seal exit or Close control' }).not.toBe('transition');
    if (await this.applicationClosed()) {
      console.info('[Trailer/Seal] Application already closed after saving.');
      return;
    }
    await this.form.closeApplication(this.form.frame.locator(jdeLocators.formHeading));
    await expect.poll(() => this.applicationClosed(), {
      timeout: 15_000, message: 'Verify trailer/seal application controls disappeared after Close',
    }).toBe(true);
    console.info('[Trailer/Seal] Application closed using the shared Close method.');
  }
}
