import { expect, type Page } from '@playwright/test';
import { JdeForm } from '../common/form';
import { FastpathPage } from './Fastpath';
import { JdeMessageProcessor } from './jdeMessages';
import type { LotRequirement } from './LotPreparation';
import { otc48Config } from '../config/OTC/48.config';

/** P4108 clears holds for existing held lots and lots created during preparation. */
export class LotHoldRemoval {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  private readonly clearedLots = new Set<string>();
  constructor(private readonly page: Page, private readonly sessionLabel = 'Third Session') {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  async remove(requirement: LotRequirement) {
    await this.removeMany([requirement]);
  }

  async removeMany(requirements: readonly LotRequirement[], onRemoved?: (requirement: LotRequirement) => void) {
    const pending = new Map<string, LotRequirement>();
    for (const requirement of requirements) {
      const key = JSON.stringify([requirement.itemNumber.trim(), requirement.branchPlant.trim(), requirement.lotNumber.trim()]);
      if (!this.clearedLots.has(key)) pending.set(key, requirement);
      else onRemoved?.(requirement);
    }
    if (!pending.size) return;
    const lot = this.form.frame.locator('input[name="0_9"]');
    await new FastpathPage(this.page).navigateTo(otc48Config.sessionPreparation.lotHoldRemoval.application, lot);
    for (const [key, requirement] of pending) {
      await this.removeOpenApplication(requirement);
      this.clearedLots.add(key);
      onRemoved?.(requirement);
    }
    await this.form.closeApplication(lot);
  }

  private async removeOpenApplication(requirement: LotRequirement) {
    const lot = this.form.frame.locator('input[name="0_9"]');
    await this.form.fillControl(lot, requirement.lotNumber);
    await this.form.fillField('Item Number', requirement.itemNumber);
    await this.form.fillControl(this.form.frame.locator('input[name="0_7"]'), requirement.branchPlant);
    await this.messages.checkAction(() => this.form.submitButton('Find (Ctrl+Alt+I)'), 'find lot for hold removal');
    await this.messages.actionAndContinue(() => this.form.submitLink(requirement.itemNumber),
      () => this.form.isFieldVisible('Lot Status Code'), 'open lot revisions');
    await this.form.verifyFieldVisible('Lot Status Code');
    await this.form.fillField('Lot Status Code', '');
    await this.form.verifyFieldValue('Lot Status Code', '');
    const locationUpdate = async () => await this.form.readFormTitle() === 'Location Lot Status Update';
    const inquiryReturned = async () => !(await this.form.isFieldVisible('Lot Status Code'))
      && !(await locationUpdate()) && await lot.isVisible();
    await this.messages.submitAndContinue('OK (Ctrl+Alt+O)', async () =>
      await locationUpdate() || await inquiryReturned(), 'remove lot hold');
    // Clearing the lot master can open W4108C instead of returning to inquiry.
    // Its OK is a separate submission, not a warning retry of the master form.
    if (await locationUpdate()) {
      await this.form.act(() => this.form.frame.locator('#formHeading').click());
      await this.messages.submitAndContinue('OK (Ctrl+Alt+O)', async () =>
        !(await locationUpdate()) && (await inquiryReturned() || await this.form.isFieldVisible('Lot Status Code')),
      'save location lot status update');
      // Some versions return to Lot Revisions; leave that saved form via Cancel.
      if (await this.form.isFieldVisible('Lot Status Code')) {
        await this.form.verifyFieldValue('Lot Status Code', '');
        await this.form.cancelForm(lot, 'Return after saving location lot status update');
      }
    }
    await expect(lot).toBeVisible();
    console.info(`[${this.sessionLabel}] Cleared hold status for lot ${requirement.lotNumber}, item ${requirement.itemNumber}.`);
  }
}
