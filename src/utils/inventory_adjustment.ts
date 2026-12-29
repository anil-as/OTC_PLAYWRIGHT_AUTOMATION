// File role: Provides shared workflow utility behavior in inventory_adjustment.ts.

import type { Page } from '@playwright/test';
import { otc48_config } from '../config/otc/48.config';
import { JdeForm } from '../common/form';
import { JdeGrid } from '../common/grid';
import { FastpathPage } from './fastpath';
import { JdeMessageProcessor } from './jde_messages';
import { current_jde_date } from './dates';
import type { InventoryAddition, LotRequirement } from './lot_preparation';

/** P4114 adds only the calculated stock shortfall for the supplied lot/location. */
export class InventoryAdjustment {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  /** Save one stock addition through the document batching path. */
  async add_quantity(requirement: LotRequirement, quantity: string) {
    await this.add_many([{ requirement, quantity }]);
  }

  /** Group additions by header branch and retain P4114 between adjustment documents. */
  async add_many(additions: readonly InventoryAddition[]) {
    if (!additions.length) return;
    for (const { quantity } of additions) {
      if (!/^\d+(?:\.\d+)?$/.test(quantity) || Number(quantity) <= 0) throw new Error('An inventory adjustment requires a positive shortfall.');
    }
    const add = this.form.frame.getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true });
    await new FastpathPage(this.page).navigate_to(otc48_config.session_preparation.inventory_adjustment.application, add);
    // Branch/Plant belongs to the document header, so each branch needs its own document.
    const branches = new Map<string, InventoryAddition[]>();
    for (const addition of additions) {
      const branch = addition.requirement.branch_plant;
      const entries = branches.get(branch) || [];
      entries.push(addition);
      branches.set(branch, entries);
    }
    for (const entries of branches.values()) await this.add_document(entries);
    if (!(await add.isVisible())) await this.form.cancel_form(add, 'Return to inventory adjustment inquiry');
    await this.form.close_application(add);
  }

  /** Enter successive rows, validate via the following blank row, then save the complete document. */
  private async add_document(additions: readonly InventoryAddition[]) {
    const add = this.form.frame.getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true });
    // After saving, JDE can leave a blank entry ready for the next lot.
    if (await add.isVisible()) {
      await this.messages.submit_and_continue('Add (Ctrl+Alt+A)',
        () => this.form.is_field_visible('Branch/Plant'), 'open inventory adjustment entry');
    }
    await this.form.verify_field_visible('Branch/Plant');
    await this.form.fill_field('Branch/Plant', additions[0].requirement.branch_plant);
    const date = current_jde_date();
    await this.form.fill_field('Transaction Date', date);
    await this.form.fill_field('G/L Date', date);
    const { grid, row_index: row_index, column } = await JdeGrid.from_column(this.form.frame, /^\s*Item\s*Number\s*$/i);
    // Column positions change with JDE layouts; never resolve the lot by nth-child.
    const quantity_column = await grid.find_column(/^\s*(?:Quantity(?:\s+(?:Adjusted|Adjustment|Transaction))?|(?:Adjusted|Adjustment|Transaction)\s+Quantity)\s*$/i);
    const unit_column = await grid.find_column(/^\s*(?:U\s*\/?\s*M|UOM|Unit\s+of\s+Measure)\s*$/i);
    const location_column = await grid.find_column(/^\s*Location\s*$/i);
    const lot_column = await grid.find_column(/^\s*Lot\s*(?:\/\s*)?(?:Serial\s*)?(?:Number\s*)?$/i);
    for (const [offset, { requirement, quantity }] of additions.entries()) {
      await grid.fill_row(row_index + offset, [
        { column, value: requirement.item_number },
        { column: quantity_column, value: quantity },
        { column: unit_column, value: requirement.unit_of_measure },
        { column: location_column, value: requirement.location },
        { column: lot_column, value: requirement.lot_number },
      ]);
      // JDE finishes a row when the following row is activated. Do this for the
      // final populated row too, before submitting the complete document.
      await grid.activate_cell(row_index + offset + 1, column);
    }
    const select_all = this.form.frame.getByRole('checkbox', { name: /^(?:Select|Unselect) all fetched records$/ });
    await this.form.act(() => select_all.check());
    await this.messages.submit_and_continue('OK (Ctrl+Alt+O)', async () =>
      await add.isVisible() || await grid.is_cell_blank(row_index, column), 'save inventory adjustment');
    for (const { requirement, quantity } of additions) {
      console.info(`[Lot Preparation] Added ${quantity} ${requirement.unit_of_measure} for item ${requirement.item_number}, lot ${requirement.lot_number}, location ${requirement.location}.`);
    }
  }
}
