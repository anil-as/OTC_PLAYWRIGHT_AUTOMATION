// File role: Implements JDE page interactions for the OTC48 process in 10_freight_update.ts.

import type { Page } from '@playwright/test';
import { otc48_config } from '../../../config/otc/48.config';
import { BatchReport, report_numbers } from '../../../common/form';

export interface FreightUpdateInput {
  ship_to: string;
  load_number: string;
}

export class FreightUpdatePage {
  constructor(private readonly page: Page) {}

  /** Submit R4981 for Excel Ship To and current loads; acknowledgement does not prove job completion. */
  async run(input: FreightUpdateInput, close = true, load_numbers?: readonly string[]) {
    if (!/^\d+$/.test(input.ship_to) || !/^\d+$/.test(input.load_number)) {
      throw new Error('Freight Update requires Ship To from Excel and the current load number.');
    }
    if (load_numbers) report_numbers(load_numbers, 'Freight Update loads');
    return { ...input, ...(load_numbers ? { load_numbers: load_numbers } : {}), ...await new BatchReport(this.page).run(otc48_config.freight_update, [
      { row: 1, field: /Ship\s*To/i, value: input.ship_to, comparison: '0' },
      { row: 3, field: /Load.*(?:Number|\(LDNM\))/i, value: input.load_number, values: load_numbers },
    ], close) };
  }

  /** Group loads by Ship To so value lists preserve each load/customer association. */
  async run_many(inputs: readonly FreightUpdateInput[], close = true) {
    report_numbers(inputs.map(input => input.load_number), 'Freight Update loads');
    if (inputs.some(input => !/^\d+$/.test(input.ship_to))) throw new Error('Freight Update requires a numeric Ship To for every load.');
    // Keep each Ship To/load association; independent lists would create unwanted combinations.
    const groups = new Map<string, FreightUpdateInput[]>();
    for (const input of inputs) groups.set(input.ship_to, [...(groups.get(input.ship_to) || []), input]);
    const results = [];
    for (const [index, group] of [...groups.values()].entries()) {
      results.push(await this.run(group[0], close && index === groups.size - 1,
        group.length > 1 ? group.map(input => input.load_number) : undefined));
    }
    return results;
  }
}
