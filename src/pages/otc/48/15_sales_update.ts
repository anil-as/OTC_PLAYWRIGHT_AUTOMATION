// File role: Implements JDE page interactions for the OTC48 process in 15_sales_update.ts.

import { expect, type Page } from '@playwright/test';
import { otc48_config } from '../../../config/otc/48.config';
import { BatchReport, report_numbers, verify_report_field, type JdeForm } from '../../../common/form';
import type { JdeMessageProcessor } from '../../../utils/jde_messages';

const order_field = /^\s*(?:Document\s*\(Order No,\s*Invoice,\s*etc\.\)|Order Number)(?:\s*\([^)]+\)\s*\(DOCO\)\s*(?:\[BC\])?)?\s*$/i;

export class SalesUpdatePage {
  constructor(private readonly main_page: Page) {}

  /** Submit Sales Update for the current order and close Batch Versions by default. */
  async run(order_number: string, close_after = true) {
    if (!/^\d+$/.test(order_number)) throw new Error('Sales Update requires the current sales order number.');
    return { order_number: order_number, ...await this.submit([order_number], close_after) };
  }

  /** Submit Sales Update for an order value list, preserving unrelated version defaults. */
  async run_many(order_numbers: readonly string[], close_after = true) {
    const orders = report_numbers(order_numbers, 'Sales Update');
    return { order_numbers: orders, ...await this.submit(orders, close_after) };
  }

  /** Prepare the shifted order criterion and follow acknowledged output forms; do not infer job completion. */
  private async submit(orders: readonly string[], close_after: boolean) {
    return await new BatchReport(this.main_page).run(otc48_config.sales_update, [
      { row: 4, field: order_field, value: orders[0], values: orders.length > 1 ? orders : undefined },
    ], close_after, {
      submit_selection: form => form.act(() => form.frame.locator('#C0_30HeaderMenu > tbody > tr > td:nth-child(2)').click()),
      selection_ready: async form => await form.frame.locator('#Select4').isVisible()
        && await form.frame.locator('#Select5').isVisible() && await form.frame.locator('#LeftOperand6').isVisible(),
      prepare_selection: (form, messages) => this.remove_recorded_defaults(form, messages),
      max_output_forms: otc48_config.sales_update.max_output_forms,
    });
  }

  /** Unlock and delete only original criteria four and five, then verify the order clause shifted to four. */
  private async remove_recorded_defaults(form: JdeForm, messages: JdeMessageProcessor) {
    // Removing recorded clauses four and five shifts the original sixth clause to four.
    const original_order = form.frame.locator('#LeftOperand6 option:checked');
    await verify_report_field(original_order, order_field, 'The original sixth Sales Update criterion must be the order number');
    const label = (await original_order.textContent())!.replace(/\s+/g, ' ').trim();
    const records = form.frame.locator('input[type="checkbox"][id^="Select"]');
    const count = await records.count();
    const select_defaults = async () => {
      for (const row of [4, 5]) {
        const selection = form.frame.locator(`#Select${row}`);
        await form.act(() => selection.check());
        await expect(selection).toBeChecked();
      }
      await expect(form.frame.locator('input[type="checkbox"][id^="Select"]:checked'),
        'Select only the two recorded Sales Update clauses').toHaveCount(2);
    };
    await select_defaults();
    const locked = form.frame.getByRole('checkbox', { name: 'Locked', exact: true });
    await messages.action_and_continue(() => form.click_button('Advanced'),
      () => locked.isVisible(), 'open Sales Update criterion properties');
    await form.act(() => locked.uncheck());
    await expect(locked).not.toBeChecked();
    await messages.action_and_continue(() => form.click_button('OK (Ctrl+Alt+O)'), async () =>
      !(await locked.isVisible()) && await form.frame.locator('#Select5').isVisible(), 'unlock Sales Update default criteria');
    await select_defaults();
    await messages.action_and_continue(() => form.click_button('Delete (Ctrl+Alt+D)'), async () => {
      if (await records.count() !== count - 2) return false;
      const labels = await form.frame.locator('#LeftOperand4 option:checked').allTextContents();
      return labels.length === 1 && labels[0].replace(/\s+/g, ' ').trim() === label;
    }, 'delete Sales Update default criteria');
    await verify_report_field(form.frame.locator('#LeftOperand4 option:checked'), order_field,
      'Sales Update order criterion must shift from row six to row four');
  }
}
