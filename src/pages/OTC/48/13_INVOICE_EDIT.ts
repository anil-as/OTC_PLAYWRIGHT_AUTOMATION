import type { Page } from '@playwright/test';
import { otc48Config } from '../../../config/OTC/48.config';
import { BatchReport, reportNumbers } from '../../../common/form';

export class InvoiceEditPage {
  constructor(private readonly secondaryPage: Page) {}

  async run(orderNumber: string, closeAfter = true) {
    if (!/^\d+$/.test(orderNumber)) throw new Error('Invoice Edit requires the current sales order number.');
    return { orderNumber, ...await this.submit([orderNumber], closeAfter) };
  }

  async runMany(orderNumbers: readonly string[], closeAfter = true) {
    const orders = reportNumbers(orderNumbers, 'Invoice Edit');
    return { orderNumbers: orders, ...await this.submit(orders, closeAfter) };
  }

  private async submit(orders: readonly string[], closeAfter: boolean) {
    // The recording supplies no table name. Resolve the unique order field by
    // its descriptive heading; duplicate DOCO options must stop rather than guess.
    return await new BatchReport(this.secondaryPage).run(otc48Config.invoiceEdit, [
      { row: 4, field: /^\s*(?:Document\s*\(Order No,\s*Invoice,\s*etc\.\)|Order Number)(?:\s*\([^)]+\)\s*\(DOCO\)\s*(?:\[BC\])?)?\s*$/i,
        value: orders[0], values: orders.length > 1 ? orders : undefined, selectField: true, comparison: '0' },
    ], closeAfter, { maxOutputForms: otc48Config.invoiceEdit.maxOutputForms });
  }
}
