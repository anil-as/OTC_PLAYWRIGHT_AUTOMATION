// File role: Implements JDE page interactions for the OTC48 process in 13_invoice_edit.ts.

import type { Page } from '@playwright/test';
import { otc48_config } from '../../../config/otc/48.config';
import { BatchReport, report_numbers } from '../../../common/form';

export class InvoiceEditPage {
  constructor(private readonly secondary_page: Page) {}

  /** Submit Invoice Edit for the current order and close Batch Versions by default. */
  async run(order_number: string, close_after = true) {
    if (!/^\d+$/.test(order_number)) throw new Error('Invoice Edit requires the current sales order number.');
    return { order_number: order_number, ...await this.submit([order_number], close_after) };
  }

  /** Submit one Invoice Edit value list for the supplied current orders. */
  async run_many(order_numbers: readonly string[], close_after = true) {
    const orders = report_numbers(order_numbers, 'Invoice Edit');
    return { order_numbers: orders, ...await this.submit(orders, close_after) };
  }

  /** Resolve the fourth order operand by heading and alias, then follow acknowledged output forms. */
  private async submit(orders: readonly string[], close_after: boolean) {
    // The recording supplies no table name. Resolve the unique order field by
    // its descriptive heading; duplicate DOCO options must stop rather than guess.
    return await new BatchReport(this.secondary_page).run(otc48_config.invoice_edit, [
      { row: 4, field: /^\s*(?:Document\s*\(Order No,\s*Invoice,\s*etc\.\)|Order Number)(?:\s*\([^)]+\)\s*\(DOCO\)\s*(?:\[BC\])?)?\s*$/i,
        value: orders[0], values: orders.length > 1 ? orders : undefined, select_field: true, comparison: '0' },
    ], close_after, { max_output_forms: otc48_config.invoice_edit.max_output_forms });
  }
}
