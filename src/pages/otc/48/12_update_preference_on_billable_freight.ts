// File role: Implements JDE page interactions for the OTC48 process in 12_update_preference_on_billable_freight.ts.

import type { Page } from '@playwright/test';
import { otc48_config } from '../../../config/otc/48.config';
import { BatchReport } from '../../../common/form';

export class UpdatePreferenceOnBillableFreightPage {
  constructor(private readonly secondary_page: Page) {}

  /** Set the sixth order criterion and submit preference after the caller acknowledges allocation. */
  async run(order_number: string, close = true) {
    if (!/^\d+$/.test(order_number)) throw new Error('A current sales order number is required for billable freight preference.');
    // The recording changes criterion six only; preserve all other version defaults.
    return { order_number: order_number, ...await new BatchReport(this.secondary_page).run(otc48_config.update_billable_freight_preference, [
      { row: 6, field: /\(F4211\)\s*\(DOCO\)/i, value: order_number, select_field: true, comparison: '0' },
    ], close) };
  }
}
