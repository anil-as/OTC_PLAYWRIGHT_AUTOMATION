// File role: Implements JDE page interactions for the OTC48 process in 14_print_invoice_domestic.ts.

import { expect, type Page } from '@playwright/test';
import { otc48_config } from '../../../config/otc/48.config';
import { BatchReport, report_numbers, verify_report_field, type JdeForm } from '../../../common/form';
import type { JdeMessageProcessor } from '../../../utils/jde_messages';

const order_field = /^\s*(?:Document\s*\(Order No,\s*Invoice,\s*etc\.\)|Order Number)(?:\s*\([^)]+\)\s*\(DOCO\)\s*(?:\[BC\])?)?\s*$/i;

export class PrintInvoiceDomesticPage {
  constructor(private readonly main_page: Page) {}

  /** Prepare domestic printing for one order; await beforeSubmit before the final report submission. */
  async run(order_number: string, before_submit?: () => Promise<void>, close = true) {
    if (!/^\d+$/.test(order_number)) throw new Error('Print Invoice Domestic requires the current sales order number.');
    return { order_number: order_number, ...await this.submit([order_number], before_submit, close) };
  }

  /** Prepare an order value list and gate final printing on the caller-provided Invoice Edit outcome. */
  async run_many(order_numbers: readonly string[], before_submit?: () => Promise<void>, close = true) {
    const orders = report_numbers(order_numbers, 'Print Invoice Domestic');
    return { order_numbers: orders, ...await this.submit(orders, before_submit, close) };
  }

  /** Prepare selection defaults and defer final submission until the caller's prerequisite succeeds. */
  private async submit(orders: readonly string[], before_submit: (() => Promise<void>) | undefined, close: boolean) {
    return await new BatchReport(this.main_page).run(otc48_config.print_invoice_domestic, [
      { row: 3, field: order_field, value: orders[0], values: orders.length > 1 ? orders : undefined },
    ], close, {
      selection_submit: 'button',
      // The locked third clause has no operand editor until Advanced unlocks it.
      selection_ready: async form => await form.frame.locator('#Select3').isVisible()
        && await form.frame.locator('#LeftOperand4').isVisible(),
      prepare_selection: (form, messages) => this.remove_recorded_default(form, messages),
      before_submit: before_submit,
    });
  }

  /** Unlock/delete only criterion three and require the original fourth order clause to shift to three. */
  private async remove_recorded_default(form: JdeForm, messages: JdeMessageProcessor) {
    // Validate the order clause before changing the preceding default clause.
    const original_order = form.frame.locator('#LeftOperand4 option:checked');
    await verify_report_field(original_order, order_field, 'The recorded fourth criterion must be the order number');
    const original_order_label = (await original_order.textContent())!.replace(/\s+/g, ' ').trim();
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
    await messages.action_and_continue(() => form.click_button('Advanced'),
      () => locked.isVisible(), 'open domestic invoice criterion properties');
    await form.act(() => locked.uncheck());
    await expect(locked).not.toBeChecked();
    await messages.action_and_continue(() => form.click_button('OK (Ctrl+Alt+O)'), async () =>
      !(await locked.isVisible()) && await selected.isVisible(), 'unlock domestic invoice default criterion');
    await form.act(() => selected.check());
    await expect(selected).toBeChecked();
    await expect(form.frame.locator('input[type="checkbox"][id^="Select"]:checked'), 'Delete only the recorded third criterion').toHaveCount(1);
    await messages.action_and_continue(() => form.click_button('Delete (Ctrl+Alt+D)'), async () => {
      if (await records.count() !== count - 1) return false;
      const labels = await form.frame.locator('#LeftOperand3 option:checked').allTextContents();
      return labels.length === 1 && labels[0].replace(/\s+/g, ' ').trim() === original_order_label;
    }, 'delete domestic invoice default criterion');
    await verify_report_field(form.frame.locator('#LeftOperand3 option:checked'), order_field,
      'Order criterion must shift from row four to row three');
  }
}
