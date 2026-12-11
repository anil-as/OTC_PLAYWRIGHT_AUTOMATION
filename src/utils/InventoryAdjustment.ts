import type { Page } from '@playwright/test';
import { otc48Config } from '../config/OTC/48.config';
import { JdeForm } from '../common/form';
import { JdeGrid } from '../common/grid';
import { FastpathPage } from './Fastpath';
import { JdeMessageProcessor } from './jdeMessages';
import { currentJdeDate } from './dates';
import type { InventoryAddition, LotRequirement } from './LotPreparation';

/** P4114 adds only the calculated stock shortfall for the supplied lot/location. */
export class InventoryAdjustment {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  async addQuantity(requirement: LotRequirement, quantity: string) {
    await this.addMany([{ requirement, quantity }]);
  }

  async addMany(additions: readonly InventoryAddition[]) {
    if (!additions.length) return;
    for (const { quantity } of additions) {
      if (!/^\d+(?:\.\d+)?$/.test(quantity) || Number(quantity) <= 0) throw new Error('An inventory adjustment requires a positive shortfall.');
    }
    const add = this.form.frame.getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true });
    await new FastpathPage(this.page).navigateTo(otc48Config.sessionPreparation.inventoryAdjustment.application, add);
    // Branch/Plant belongs to the document header, so each branch needs its own document.
    const branches = new Map<string, InventoryAddition[]>();
    for (const addition of additions) {
      const branch = addition.requirement.branchPlant;
      const entries = branches.get(branch) || [];
      entries.push(addition);
      branches.set(branch, entries);
    }
    for (const entries of branches.values()) await this.addDocument(entries);
    if (!(await add.isVisible())) await this.form.cancelForm(add, 'Return to inventory adjustment inquiry');
    await this.form.closeApplication(add);
  }

  private async addDocument(additions: readonly InventoryAddition[]) {
    const add = this.form.frame.getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true });
    // After saving, JDE can leave a blank entry ready for the next lot.
    if (await add.isVisible()) {
      await this.messages.submitAndContinue('Add (Ctrl+Alt+A)',
        () => this.form.isFieldVisible('Branch/Plant'), 'open inventory adjustment entry');
    }
    await this.form.verifyFieldVisible('Branch/Plant');
    await this.form.fillField('Branch/Plant', additions[0].requirement.branchPlant);
    const date = currentJdeDate();
    await this.form.fillField('Transaction Date', date);
    await this.form.fillField('G/L Date', date);
    const { grid, rowIndex, column } = await JdeGrid.fromColumn(this.form.frame, /^\s*Item\s*Number\s*$/i);
    // Column positions change with JDE layouts; never resolve the lot by nth-child.
    const quantityColumn = await grid.findColumn(/^\s*(?:Quantity(?:\s+(?:Adjusted|Adjustment|Transaction))?|(?:Adjusted|Adjustment|Transaction)\s+Quantity)\s*$/i);
    const unitColumn = await grid.findColumn(/^\s*(?:U\s*\/?\s*M|UOM|Unit\s+of\s+Measure)\s*$/i);
    const locationColumn = await grid.findColumn(/^\s*Location\s*$/i);
    const lotColumn = await grid.findColumn(/^\s*Lot\s*(?:\/\s*)?(?:Serial\s*)?(?:Number\s*)?$/i);
    for (const [offset, { requirement, quantity }] of additions.entries()) {
      await grid.fillRow(rowIndex + offset, [
        { column, value: requirement.itemNumber },
        { column: quantityColumn, value: quantity },
        { column: unitColumn, value: requirement.unitOfMeasure },
        { column: locationColumn, value: requirement.location },
        { column: lotColumn, value: requirement.lotNumber },
      ]);
      // JDE finishes a row when the following row is activated. Do this for the
      // final populated row too, before submitting the complete document.
      await grid.activateCell(rowIndex + offset + 1, column);
    }
    const selectAll = this.form.frame.getByRole('checkbox', { name: /^(?:Select|Unselect) all fetched records$/ });
    await this.form.act(() => selectAll.check());
    await this.messages.submitAndContinue('OK (Ctrl+Alt+O)', async () =>
      await add.isVisible() || await grid.isCellBlank(rowIndex, column), 'save inventory adjustment');
    for (const { requirement, quantity } of additions) {
      console.info(`[Lot Preparation] Added ${quantity} ${requirement.unitOfMeasure} for item ${requirement.itemNumber}, lot ${requirement.lotNumber}, location ${requirement.location}.`);
    }
  }
}
