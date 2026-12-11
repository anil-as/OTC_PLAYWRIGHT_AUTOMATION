import { expect, type Page } from '@playwright/test';
import { otc48Config } from '../../../config/OTC/48.config';
import { BatchReport, reportNumbers, verifyReportField, type JdeForm } from '../../../common/form';
import type { JdeMessageProcessor } from '../../../utils/jdeMessages';

const orderField = /^\s*(?:Document\s*\(Order No,\s*Invoice,\s*etc\.\)|Order Number)(?:\s*\([^)]+\)\s*\(DOCO\)\s*(?:\[BC\])?)?\s*$/i;

export class PrintInvoiceDomesticPage {
  constructor(private readonly mainPage: Page) {}

  async run(orderNumber: string, beforeSubmit?: () => Promise<void>, close = true) {
    if (!/^\d+$/.test(orderNumber)) throw new Error('Print Invoice Domestic requires the current sales order number.');
    return { orderNumber, ...await this.submit([orderNumber], beforeSubmit, close) };
  }

  async runMany(orderNumbers: readonly string[], beforeSubmit?: () => Promise<void>, close = true) {
    const orders = reportNumbers(orderNumbers, 'Print Invoice Domestic');
    return { orderNumbers: orders, ...await this.submit(orders, beforeSubmit, close) };
  }

  private async submit(orders: readonly string[], beforeSubmit: (() => Promise<void>) | undefined, close: boolean) {
    return await new BatchReport(this.mainPage).run(otc48Config.printInvoiceDomestic, [
      { row: 3, field: orderField, value: orders[0], values: orders.length > 1 ? orders : undefined },
    ], close, {
      selectionSubmit: 'button',
      // The locked third clause has no operand editor until Advanced unlocks it.
      selectionReady: async form => await form.frame.locator('#Select3').isVisible()
        && await form.frame.locator('#LeftOperand4').isVisible(),
      prepareSelection: (form, messages) => this.removeRecordedDefault(form, messages),
      beforeSubmit,
    });
  }

  private async removeRecordedDefault(form: JdeForm, messages: JdeMessageProcessor) {
    // Validate the order clause before changing the preceding default clause.
    const originalOrder = form.frame.locator('#LeftOperand4 option:checked');
    await verifyReportField(originalOrder, orderField, 'The recorded fourth criterion must be the order number');
    const originalOrderLabel = (await originalOrder.textContent())!.replace(/\s+/g, ' ').trim();
    // Locked clauses render as plain text, so editable operand counts change
    // when unlocking. Row selectors include locked clauses and the blank row.
    const records = form.frame.locator('input[type="checkbox"][id^="Select"]');
    const count = await records.count();
    await expect(form.frame.locator('#Select3')).toHaveCount(1);
    const selected = form.frame.locator('#Select3');
    await form.act(() => selected.check());
    await expect(selected).toBeChecked();
    await expect(form.frame.locator('input[type="checkbox"][id^="Select"]:checked'), 'Select only the recorded third criterion').toHaveCount(1);
    const locked = form.frame.getByRole('checkbox', { name: 'Locked', exact: true });
    await messages.actionAndContinue(() => form.clickButton('Advanced'),
      () => locked.isVisible(), 'open domestic invoice criterion properties');
    await form.act(() => locked.uncheck());
    await expect(locked).not.toBeChecked();
    await messages.actionAndContinue(() => form.clickButton('OK (Ctrl+Alt+O)'), async () =>
      !(await locked.isVisible()) && await selected.isVisible(), 'unlock domestic invoice default criterion');
    await form.act(() => selected.check());
    await expect(selected).toBeChecked();
    await expect(form.frame.locator('input[type="checkbox"][id^="Select"]:checked'), 'Delete only the recorded third criterion').toHaveCount(1);
    await messages.actionAndContinue(() => form.clickButton('Delete (Ctrl+Alt+D)'), async () => {
      if (await records.count() !== count - 1) return false;
      const labels = await form.frame.locator('#LeftOperand3 option:checked').allTextContents();
      return labels.length === 1 && labels[0].replace(/\s+/g, ' ').trim() === originalOrderLabel;
    }, 'delete domestic invoice default criterion');
    await verifyReportField(form.frame.locator('#LeftOperand3 option:checked'), orderField,
      'Order criterion must shift from row four to row three');
  }
}
