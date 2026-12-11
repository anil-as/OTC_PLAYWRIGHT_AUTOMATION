import type { Page } from '@playwright/test';
import { otc48Config } from '../../../config/OTC/48.config';
import { BatchReport, reportNumbers } from '../../../common/form';

export interface FreightUpdateInput {
  shipTo: string;
  loadNumber: string;
}

export class FreightUpdatePage {
  constructor(private readonly page: Page) {}

  async run(input: FreightUpdateInput, close = true, loadNumbers?: readonly string[]) {
    if (!/^\d+$/.test(input.shipTo) || !/^\d+$/.test(input.loadNumber)) {
      throw new Error('Freight Update requires Ship To from Excel and the current load number.');
    }
    if (loadNumbers) reportNumbers(loadNumbers, 'Freight Update loads');
    return { ...input, ...(loadNumbers ? { loadNumbers } : {}), ...await new BatchReport(this.page).run(otc48Config.freightUpdate, [
      { row: 1, field: /Ship\s*To/i, value: input.shipTo, comparison: '0' },
      { row: 3, field: /Load.*(?:Number|\(LDNM\))/i, value: input.loadNumber, values: loadNumbers },
    ], close) };
  }

  async runMany(inputs: readonly FreightUpdateInput[], close = true) {
    reportNumbers(inputs.map(input => input.loadNumber), 'Freight Update loads');
    if (inputs.some(input => !/^\d+$/.test(input.shipTo))) throw new Error('Freight Update requires a numeric Ship To for every load.');
    // Keep each Ship To/load association; independent lists would create unwanted combinations.
    const groups = new Map<string, FreightUpdateInput[]>();
    for (const input of inputs) groups.set(input.shipTo, [...(groups.get(input.shipTo) || []), input]);
    const results = [];
    for (const [index, group] of [...groups.values()].entries()) {
      results.push(await this.run(group[0], close && index === groups.size - 1,
        group.length > 1 ? group.map(input => input.loadNumber) : undefined));
    }
    return results;
  }
}
