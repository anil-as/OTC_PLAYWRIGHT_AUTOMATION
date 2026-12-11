import type { Page } from '@playwright/test';
import { otc48Config } from '../../../config/OTC/48.config';
import { BatchReport } from '../../../common/form';

export interface FreightUpdateInput {
  shipTo: string;
  loadNumber: string;
}

export class FreightUpdatePage {
  constructor(private readonly page: Page) {}

  async run(input: FreightUpdateInput, close = true) {
    if (!/^\d+$/.test(input.shipTo) || !/^\d+$/.test(input.loadNumber)) {
      throw new Error('Freight Update requires Ship To from Excel and the current load number.');
    }
    return { ...input, ...await new BatchReport(this.page).run(otc48Config.freightUpdate, [
      { row: 1, field: /Ship\s*To/i, value: input.shipTo, comparison: '0' },
      { row: 3, field: /Load.*(?:Number|\(LDNM\))/i, value: input.loadNumber },
    ], close) };
  }
}
