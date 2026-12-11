import { expect, test, type Page } from '@playwright/test';
import { JdeForm } from '../common/form';
import { JdeGrid, type JdeGridRecord } from '../common/grid';
import { FastpathPage } from './Fastpath';
import { JdeMessageProcessor } from './jdeMessages';
import { normalizeLocation, type LotRequirement, type LotAvailability } from './LotPreparation';
import { otc48Config } from '../config/OTC/48.config';

/** P41202: compare On Hand for the Excel item, branch, U/M, lot and location. */
export class LotAvailabilityCheck {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  private applicationOpen = false;
  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  async read(requirement: LotRequirement): Promise<LotAvailability> {
    return (await this.readMany([requirement]))[0];
  }

  async readMany(requirements: readonly LotRequirement[], onResult?: (requirement: LotRequirement, result: LotAvailability) => void): Promise<LotAvailability[]> {
    if (!requirements.length) return [];
    await this.open();
    const results: LotAvailability[] = [];
    for (const requirement of requirements) {
      const result = await this.readOpenApplication(requirement);
      results.push(result);
      onResult?.(requirement, result);
    }
    return results;
  }

  /** Own the inquiry's lifetime separately from each line's query. */
  private async open() {
    const item = this.form.frame.getByRole('textbox', { name: 'Item Number', exact: true });
    if (!this.applicationOpen) {
      await new FastpathPage(this.page).navigateTo(otc48Config.sessionPreparation.lotAvailability.application, item);
      this.applicationOpen = true;
    }
    await this.form.waitForIdle();
    await this.messages.abortOnErrors('prepare On Hand inquiry');
  }

  async close() {
    if (!this.applicationOpen) return;
    await this.form.closeApplication(this.form.frame.getByRole('textbox', { name: 'Item Number', exact: true }));
    this.applicationOpen = false;
  }

  private async readOpenApplication(requirement: LotRequirement): Promise<LotAvailability> {
    const lot = this.form.frame.getByRole('textbox', { name: 'Lot/Serial', exact: true });
    let lotCleared = false;
    for (const [name, value] of [
      ['Item Number', requirement.itemNumber], ['Branch/Plant', requirement.branchPlant], ['U/M', requirement.unitOfMeasure],
    ]) {
      const field = this.form.formField(name);
      // Read live controls rather than caching values: item validation can reset
      // branch/UOM defaults. Unchanged filters need no extra exit-validation cycle.
      if ((await field.inputValue()).trim() === value.trim()) continue;
      if (!lotCleared && await lot.isVisible()) {
        await this.form.act(() => lot.fill(''));
        lotCleared = true;
      }
      await this.form.fillControl(field, value);
    }
    // Some layouts create the QBE row on the first Find. Once it exists,
    // enter the new lot and query directly instead of fetching every lot first.
    if (!(await lot.isVisible())) {
      await this.messages.checkAction(() => this.form.submitButton('Find (Ctrl+Alt+I)'), 'initialize item availability grid');
    }
    await this.form.act(() => lot.fill(requirement.lotNumber));
    await this.messages.checkAction(() => this.form.submitAction(() => lot.press('Enter')), 'filter lot availability');
    const grid = new JdeGrid(this.form.frame, '0_319');
    const columns = {
      location: /^\s*Location\s*$/i,
      lot: /^\s*Lot\s*(?:\/?\s*Serial\s*)?(?:Number\s*)?$/i,
      onHand: /^\s*(?:On\s*Hand(?:\s*(?:Quantity|Qty))?|(?:Quantity|Qty)\s*On\s*Hand)\s*$/i,
      lotStatus: /^\s*Lot\s*Status(?:\s*Code)?\s*$/i,
    };
    // P41202 counts its GRAND TOTAL row as a record even when no lot matches.
    // Inspect that completed-query result separately from actual inventory rows.
    let rows: JdeGridRecord[] = [];
    let noRecords = false;
    try {
      await expect.poll(async () => {
        const displayed = await grid.readRecords(columns);
        const isTotal = (row: JdeGridRecord) => /^\s*GRAND\s+TOTAL\s*:?\s*$/i.test(row.values.location);
        rows = displayed.filter(row => !isTotal(row) && row.values.location && row.values.lot);
        if (rows.some(row => row.values.lot.trim() === requirement.lotNumber)) return true;
        if (displayed.length > 0 && displayed.every(row => isTotal(row) && !row.values.lot)) {
          noRecords = true;
          return true;
        }
        const empty = this.form.frame.getByText(/^\s*(?:No (?:records|rows)(?: (?:found|fetched|to display))?\.?|Records\s*(?:0(?:\s*[-\u2013]\s*0)?|1\s*[-\u2013]\s*0)|0\s+Records)\s*$/i);
        noRecords = await empty.count() > 0 && await empty.first().isVisible();
        return noRecords && rows.length === 0;
      }, { timeout: 30_000, message: `Wait for confirmed lot ${requirement.lotNumber} availability results` }).toBe(true);
    } catch (error) {
      console.error(`[Lot Preparation] Unconfirmed results for lot ${requirement.lotNumber}: ${JSON.stringify(rows)}`);
      try {
        await test.info().attach('secondary-lot-availability-screen', {
          body: await this.page.screenshot({ timeout: 5_000 }), contentType: 'image/png',
        });
        await test.info().attach('secondary-lot-availability-details', {
          body: await this.form.frame.locator('body').innerText({ timeout: 2_000 }), contentType: 'text/plain',
        });
      } catch { /* Preserve the original query failure if capture is unavailable. */ }
      throw error;
    }
    rows = rows.filter(row => row.values.lot.trim() === requirement.lotNumber);
    const matching = rows.filter(row => normalizeLocation(row.values.location) === normalizeLocation(requirement.location));
    if (matching.length > 1) throw new Error(`Multiple availability rows match lot ${requirement.lotNumber} and location ${requirement.location}; refusing an ambiguous adjustment.`);
    const result: LotAvailability = {
      lotExists: !noRecords && rows.length > 0,
      locationExists: matching.length === 1,
      lotStatusCode: (matching[0] || rows.find(row => row.values.lotStatus.trim()))?.values.lotStatus.trim() || '',
      // JDE displays zero stock as blank; let preparation add the required shortfall.
      onHandQuantity: matching[0]?.values.onHand?.trim() || '0',
    };
    console.info(`[Lot Preparation] Item ${requirement.itemNumber}, lot ${requirement.lotNumber}, location ${requirement.location}: On Hand ${result.onHandQuantity} ${requirement.unitOfMeasure}, Lot Status Code ${result.lotStatusCode || '(blank)'}.`);
    return result;
  }
}
