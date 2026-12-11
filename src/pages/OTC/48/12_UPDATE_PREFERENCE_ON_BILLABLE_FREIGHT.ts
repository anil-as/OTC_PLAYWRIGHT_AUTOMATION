import type { Page } from '@playwright/test';
import { otc48Config } from '../../../config/OTC/48.config';
import { BatchReport } from '../../../common/form';

export class UpdatePreferenceOnBillableFreightPage {
  constructor(private readonly secondaryPage: Page) {}

  async run(orderNumber: string, close = true) {
    if (!/^\d+$/.test(orderNumber)) throw new Error('A current sales order number is required for billable freight preference.');
    // The recording changes criterion six only; preserve all other version defaults.
    return { orderNumber, ...await new BatchReport(this.secondaryPage).run(otc48Config.updateBillableFreightPreference, [
      { row: 6, field: /\(F4211\)\s*\(DOCO\)/i, value: orderNumber, selectField: true, comparison: '0' },
    ], close) };
  }
}
