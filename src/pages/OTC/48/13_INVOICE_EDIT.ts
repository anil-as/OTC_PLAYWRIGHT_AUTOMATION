import type { Page } from '@playwright/test';
import { otc48Config } from '../../../config/OTC/48.config';
import { BatchReport } from '../../../common/form';

export class InvoiceEditPage {
  constructor(private readonly secondaryPage: Page) {}

  async run(orderNumber: string, closeAfter = true) {
    if (!/^\d+$/.test(orderNumber)) throw new Error('Invoice Edit requires the current sales order number.');
    // The recording supplies no table name. Resolve the unique order field by
    // its descriptive heading; duplicate DOCO options must stop rather than guess.
    return { orderNumber, ...await new BatchReport(this.secondaryPage).run(otc48Config.invoiceEdit, [
      { row: 4, field: /^\s*(?:Document\s*\(Order No,\s*Invoice,\s*etc\.\)|Order Number)(?:\s*\([^)]+\)\s*\(DOCO\)\s*(?:\[BC\])?)?\s*$/i,
        value: orderNumber, selectField: true, comparison: '0' },
    ], closeAfter, { maxOutputForms: otc48Config.invoiceEdit.maxOutputForms }) };
  }
}
