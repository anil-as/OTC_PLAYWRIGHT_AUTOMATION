// File role: Provides shared workflow utility behavior in lot_availability.ts.

import { expect, test, type Page } from '@playwright/test';
import { JdeForm } from '../common/form';
import { JdeGrid, type JdeGridRecord } from '../common/grid';
import { FastpathPage } from './fastpath';
import { JdeMessageProcessor } from './jde_messages';
import { normalize_location, type LotRequirement, type LotAvailability } from './lot_preparation';
import { otc48_config } from '../config/otc/48.config';

/** P41202: compare On Hand for the Excel item, branch, U/M, lot and location. */
export class LotAvailabilityCheck {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  private application_open = false;
  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  /** Query one lot while retaining P41202 for subsequent reads; the caller closes explicitly. */
  async read(requirement: LotRequirement): Promise<LotAvailability> {
    return (await this.read_many([requirement]))[0];
  }

  /** Query each requirement in the same application and publish each initial On Hand result. */
  async read_many(requirements: readonly LotRequirement[], on_result?: (requirement: LotRequirement, result: LotAvailability) => void): Promise<LotAvailability[]> {
    if (!requirements.length) return [];
    await this.open();
    const results: LotAvailability[] = [];
    for (const requirement of requirements) {
      const result = await this.read_open_application(requirement);
      results.push(result);
      on_result?.(requirement, result);
    }
    return results;
  }

  /** Own the inquiry's lifetime separately from each line's query. */
  private async open() {
    const item = this.form.frame.getByRole('textbox', { name: 'Item Number', exact: true });
    if (!this.application_open) {
      await new FastpathPage(this.page).navigate_to(otc48_config.session_preparation.lot_availability.application, item);
      this.application_open = true;
    }
    await this.form.wait_for_idle();
    await this.messages.abort_on_errors('prepare On Hand inquiry');
  }

  /** Close the retained inquiry before switching applications or ending stock checks. */
  async close() {
    if (!this.application_open) return;
    await this.form.close_application(this.form.frame.getByRole('textbox', { name: 'Item Number', exact: true }));
    this.application_open = false;
  }

  /** Validate live filters in dependency order and query the required lot, including status and On Hand. */
  private async read_open_application(requirement: LotRequirement): Promise<LotAvailability> {
    const lot = this.form.frame.getByRole('textbox', { name: 'Lot/Serial', exact: true });
    let lot_cleared = false;
    for (const [name, value] of [
      ['Item Number', requirement.item_number], ['Branch/Plant', requirement.branch_plant], ['U/M', requirement.unit_of_measure],
    ]) {
      const field = this.form.form_field(name);
      // Read live controls rather than caching values: item validation can reset
      // branch/UOM defaults. Unchanged filters need no extra exit-validation cycle.
      if ((await field.inputValue()).trim() === value.trim()) continue;
      if (!lot_cleared && await lot.isVisible()) {
        await this.form.act(() => lot.fill(''));
        lot_cleared = true;
      }
      await this.form.fill_control(field, value);
    }
    // Some layouts create the QBE row on the first Find. Once it exists,
    // enter the new lot and query directly instead of fetching every lot first.
    if (!(await lot.isVisible())) {
      await this.messages.check_action(() => this.form.submit_button('Find (Ctrl+Alt+I)'), 'initialize item availability grid');
    }
    await this.form.act(() => lot.fill(requirement.lot_number));
    await this.messages.check_action(() => this.form.submit_action(() => lot.press('Enter')), 'filter lot availability');
    const grid = new JdeGrid(this.form.frame, '0_319');
    const columns = {
      location: /^\s*Location\s*$/i,
      lot: /^\s*Lot\s*(?:\/?\s*Serial\s*)?(?:Number\s*)?$/i,
      on_hand: /^\s*(?:On\s*Hand(?:\s*(?:Quantity|Qty))?|(?:Quantity|Qty)\s*On\s*Hand)\s*$/i,
      lot_status: /^\s*Lot\s*Status(?:\s*Code)?\s*$/i,
    };
    // P41202 counts its GRAND TOTAL row as a record even when no lot matches.
    // Inspect that completed-query result separately from actual inventory rows.
    let rows: JdeGridRecord[] = [];
    let no_records = false;
    try {
      await expect.poll(async () => {
        const displayed = await grid.read_records(columns);
        const is_total = (row: JdeGridRecord) => /^\s*GRAND\s+TOTAL\s*:?\s*$/i.test(row.values.location);
        rows = displayed.filter(row => !is_total(row) && row.values.location && row.values.lot);
        if (rows.some(row => row.values.lot.trim() === requirement.lot_number)) return true;
        if (displayed.length > 0 && displayed.every(row => is_total(row) && !row.values.lot)) {
          no_records = true;
          return true;
        }
        const empty = this.form.frame.getByText(/^\s*(?:No (?:records|rows)(?: (?:found|fetched|to display))?\.?|Records\s*(?:0(?:\s*[-\u2013]\s*0)?|1\s*[-\u2013]\s*0)|0\s+Records)\s*$/i);
        no_records = await empty.count() > 0 && await empty.first().isVisible();
        return no_records && rows.length === 0;
      }, { timeout: 30_000, message: `Wait for confirmed lot ${requirement.lot_number} availability results` }).toBe(true);
    } catch (error) {
      console.error(`[Lot Preparation] Unconfirmed results for lot ${requirement.lot_number}: ${JSON.stringify(rows)}`);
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
    rows = rows.filter(row => row.values.lot.trim() === requirement.lot_number);
    const matching = rows.filter(row => normalize_location(row.values.location) === normalize_location(requirement.location));
    if (matching.length > 1) throw new Error(`Multiple availability rows match lot ${requirement.lot_number} and location ${requirement.location}; refusing an ambiguous adjustment.`);
    const result: LotAvailability = {
      lot_exists: !no_records && rows.length > 0,
      location_exists: matching.length === 1,
      lot_status_code: (matching[0] || rows.find(row => row.values.lot_status.trim()))?.values.lot_status.trim() || '',
      // JDE displays zero stock as blank; let preparation add the required shortfall.
      on_hand_quantity: matching[0]?.values.on_hand?.trim() || '0',
    };
    console.info(`[Lot Preparation] Item ${requirement.item_number}, lot ${requirement.lot_number}, location ${requirement.location}: On Hand ${result.on_hand_quantity} ${requirement.unit_of_measure}, Lot Status Code ${result.lot_status_code || '(blank)'}.`);
    return result;
  }
}
