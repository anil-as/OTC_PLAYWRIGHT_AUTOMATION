import { expect, type Page } from '@playwright/test';
import { otc48Config } from '../../../config/OTC/48.config';
import { BatchReport, reportNumbers, verifyReportField, type JdeForm } from '../../../common/form';
import type { JdeMessageProcessor } from '../../../utils/jdeMessages';

const orderField = /^\s*(?:Document\s*\(Order No,\s*Invoice,\s*etc\.\)|Order Number)(?:\s*\([^)]+\)\s*\(DOCO\)\s*(?:\[BC\])?)?\s*$/i;

export class SalesUpdatePage {
  constructor(private readonly mainPage: Page) {}

  async run(orderNumber: string, closeAfter = true) {
    if (!/^\d+$/.test(orderNumber)) throw new Error('Sales Update requires the current sales order number.');
    return { orderNumber, ...await this.submit([orderNumber], closeAfter) };
  }

  async runMany(orderNumbers: readonly string[], closeAfter = true) {
    const orders = reportNumbers(orderNumbers, 'Sales Update');
    return { orderNumbers: orders, ...await this.submit(orders, closeAfter) };
  }

  private async submit(orders: readonly string[], closeAfter: boolean) {
    return await new BatchReport(this.mainPage).run(otc48Config.salesUpdate, [
      { row: 4, field: orderField, value: orders[0], values: orders.length > 1 ? orders : undefined },
    ], closeAfter, {
      submitSelection: form => form.act(() => form.frame.locator('#C0_30HeaderMenu > tbody > tr > td:nth-child(2)').click()),
      selectionReady: async form => await form.frame.locator('#Select4').isVisible()
        && await form.frame.locator('#Select5').isVisible() && await form.frame.locator('#LeftOperand6').isVisible(),
      prepareSelection: (form, messages) => this.removeRecordedDefaults(form, messages),
      maxOutputForms: otc48Config.salesUpdate.maxOutputForms,
    });
  }

  private async removeRecordedDefaults(form: JdeForm, messages: JdeMessageProcessor) {
    // Removing recorded clauses four and five shifts the original sixth clause to four.
    const originalOrder = form.frame.locator('#LeftOperand6 option:checked');
    await verifyReportField(originalOrder, orderField, 'The original sixth Sales Update criterion must be the order number');
    const label = (await originalOrder.textContent())!.replace(/\s+/g, ' ').trim();
    const records = form.frame.locator('input[type="checkbox"][id^="Select"]');
    const count = await records.count();
    const selectDefaults = async () => {
      for (const row of [4, 5]) {
        const selection = form.frame.locator(`#Select${row}`);
        await form.act(() => selection.check());
        await expect(selection).toBeChecked();
      }
      await expect(form.frame.locator('input[type="checkbox"][id^="Select"]:checked'),
        'Select only the two recorded Sales Update clauses').toHaveCount(2);
    };
    await selectDefaults();
    const locked = form.frame.getByRole('checkbox', { name: 'Locked', exact: true });
    await messages.actionAndContinue(() => form.clickButton('Advanced'),
      () => locked.isVisible(), 'open Sales Update criterion properties');
    await form.act(() => locked.uncheck());
    await expect(locked).not.toBeChecked();
    await messages.actionAndContinue(() => form.clickButton('OK (Ctrl+Alt+O)'), async () =>
      !(await locked.isVisible()) && await form.frame.locator('#Select5').isVisible(), 'unlock Sales Update default criteria');
    await selectDefaults();
    await messages.actionAndContinue(() => form.clickButton('Delete (Ctrl+Alt+D)'), async () => {
      if (await records.count() !== count - 2) return false;
      const labels = await form.frame.locator('#LeftOperand4 option:checked').allTextContents();
      return labels.length === 1 && labels[0].replace(/\s+/g, ' ').trim() === label;
    }, 'delete Sales Update default criteria');
    await verifyReportField(form.frame.locator('#LeftOperand4 option:checked'), orderField,
      'Sales Update order criterion must shift from row six to row four');
  }
}
