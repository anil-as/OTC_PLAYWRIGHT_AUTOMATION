import { expect, type Page } from '@playwright/test';
import { otc48Config } from '../../../config/OTC/48.config';
import { JdeForm } from '../../../common/form';
import { pickConfirmLocators } from '../../../common/locators';
import { FastpathPage } from '../../../utils/Fastpath';
import { JdeMessageProcessor } from '../../../utils/jdeMessages';

export interface PickConfirmResult {
  orderNumber: string;
  orderType: string;
  confirmationBatches: number;
  allPicksConfirmed: true;
}

/** P4205: confirm each returned group, then Find again until no pending picks remain. */
export class PickConfirmPage {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  private applicationOpen = false;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  private pendingRows() {
    // Scope to JDE data rows so Select All, layout tables and totals cannot
    // masquerade as pending records. Checkbox names may be empty until focused.
    return this.form.frame.locator(pickConfirmLocators.dataRows)
      .filter({ has: this.form.frame.locator(pickConfirmLocators.rowSelectors) })
      .filter({ visible: true });
  }

  private async isInquiry() {
    return await this.form.frame.getByRole('button', { name: 'Find (Ctrl+Alt+I)', exact: true }).isVisible()
      && await this.form.frame.getByRole('button', { name: 'Select (Ctrl+Alt+S)', exact: true }).isVisible()
      && !(await this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true }).isVisible())
      && await this.form.isFieldVisible('Order Number');
  }

  private async findPending(orderNumber: string, orderType: string, previousBatch?: string) {
    // Some versions reset inquiry filters after a confirmation. Re-read them
    // before each Find so subsequent batches stay scoped to this order.
    for (const [name, value] of [['Order Number', orderNumber], ['Order Type', orderType]]) {
      if ((await this.form.formField(name).inputValue()).trim() !== value) await this.form.fillField(name, value);
      await this.form.verifyFieldValue(name, value);
    }
    await this.messages.checkAction(() => this.form.submitButton('Find (Ctrl+Alt+I)'), 'find pending pick confirmations');
    let result: { empty: boolean; fingerprint: string } | undefined;
    let failed: { error: unknown } | undefined;
    try {
      await expect.poll(async () => {
        try {
          await this.messages.abortOnErrors('read pending pick confirmations');
          const rows = await this.pendingRows().evaluateAll(rows => rows.map(row => ({
            text: (row as HTMLElement).innerText.replace(/\s+/g, ' ').trim(),
            values: Array.from(row.querySelectorAll<HTMLInputElement>('input:not([type="checkbox"]):not([type="radio"])'))
              .map(input => input.value.trim()),
          })));
          if (rows.length) {
            const fingerprint = JSON.stringify(rows);
            // A stale Find response must not cause another confirmation of
            // the same group. Wait for changed results instead of resubmitting.
            if (fingerprint === previousBatch) return false;
            result = { empty: false, fingerprint };
            return true;
          }
          const empty = this.form.frame.getByText(pickConfirmLocators.emptyResults).filter({ visible: true });
          if (await empty.count() === 0) return false;
          result = { empty: true, fingerprint: '' };
          return true;
        } catch (error) {
          failed = { error };
          return true;
        }
      }, { timeout: 30_000, message: 'Wait for fresh pending pick rows or an explicit empty result' }).toBe(true);
    } catch (error) {
      throw new Error(`Pick Confirm for order ${orderNumber}: no fresh inquiry result; the previous group will not be submitted again.`, { cause: error });
    }
    if (failed) throw failed.error;
    return result!;
  }

  async confirm(orderNumber: string, orderType: string = otc48Config.pickConfirm.orderType, closeAfter = true): Promise<PickConfirmResult> {
    orderNumber = orderNumber.trim(); orderType = orderType.trim();
    if (!/^\d+$/.test(orderNumber) || !/^[A-Za-z0-9]+$/.test(orderType)) {
      throw new Error('Pick Confirm requires the current numeric order number and an order type.');
    }
    const { application, version, maxConfirmationBatches } = otc48Config.pickConfirm;
    if (!this.applicationOpen) {
      await new FastpathPage(this.page).navigateTo(`${application} ${version}`, this.form.formField('Order Number'));
      this.applicationOpen = true;
    }
    await this.form.waitForIdle();
    await this.messages.abortOnErrors('prepare Pick Confirm inquiry');
    await expect.poll(() => this.isInquiry(), { timeout: 60_000, message: 'Wait for the Pick Confirm inquiry' }).toBe(true);
    // JDE renames the checked control to "Clear all fetched records".
    // Match both states so verification survives the selection response.
    const selectAll = this.form.frame.getByRole('checkbox', { name: pickConfirmLocators.selectAllRecords });
    const ok = this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true });
    let confirmationBatches = 0;
    let previousBatch: string | undefined;
    for (;;) {
      const batch = await this.findPending(orderNumber, orderType, previousBatch);
      if (batch.empty) break;
      if (confirmationBatches >= maxConfirmationBatches) {
        throw new Error(`Pick Confirm for order ${orderNumber} still has pending rows after ${confirmationBatches} batches.`);
      }
      // Select opens one returned group; its own Select All confirms all of
      // that group's lines. Subsequent Find queries discover any other groups.
      await this.form.act(() => this.pendingRows().first().click());
      await this.messages.submitAndContinue('Select (Ctrl+Alt+S)', async () =>
        await ok.isVisible() && await selectAll.isVisible() && !(await this.isInquiry()), 'open pick confirmation');
      await this.form.act(() => selectAll.check());
      await expect(selectAll).toBeChecked();
      let selectionFailure: { error: unknown } | undefined;
      await expect.poll(async () => {
        try {
          await this.messages.abortOnErrors('verify selected pick lines');
          const selected = await this.pendingRows().getByRole('checkbox').evaluateAll(inputs =>
            inputs.map(input => (input as HTMLInputElement).checked));
          return selected.length > 0 && selected.every(Boolean);
        } catch (error) {
          selectionFailure = { error };
          return true;
        }
      }, { timeout: 15_000, message: 'Verify every fetched pick line is selected before OK' }).toBe(true);
      if (selectionFailure) throw selectionFailure.error;
      await this.messages.submitAndContinue('OK (Ctrl+Alt+O)', () => this.isInquiry(), 'confirm picked lines');
      confirmationBatches++;
      previousBatch = batch.fingerprint;
      console.info(`[Pick Confirm] Order ${orderNumber}: confirmed batch ${confirmationBatches}; finding remaining rows.`);
    }
    // Only an explicit zero-result Find completes this process, including when
    // the order had no pending picks on entry. Never use a fixed repeat count.
    if (closeAfter) {
      await this.form.closeApplication(this.form.formField('Order Number'));
      this.applicationOpen = false;
    }
    console.info(`[Pick Confirm] Order ${orderNumber}: no pending rows; application ${closeAfter ? 'closed' : 'kept open for the next order'}.`);
    return { orderNumber, orderType, confirmationBatches, allPicksConfirmed: true };
  }
}
