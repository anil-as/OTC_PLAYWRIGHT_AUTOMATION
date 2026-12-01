import { expect, type FrameLocator } from '@playwright/test';

export interface JdeGridValue {
  /** Visible header text, including spaces; wrapped header labels are normalized below. */
  column: string;
  value: string;
}

/** Edit virtualized JDE grids by stable column IDs, not the positions of visible cells. */
export class JdeGrid {
  constructor(private readonly frame: FrameLocator, private readonly gridId = '0_1') {
    // IDs are interpolated into attribute selectors; reject unexpected selector syntax.
    if (!/^[\w.-]+$/.test(gridId)) throw new Error(`Invalid JDE grid ID: ${gridId}`);
  }

  /** Reveal a header through the data viewport's scrollbar and return its JDE colindex. */
  async scrollToColumn(column: string): Promise<string> {
    // Escape regex punctuation and allow headers such as "Promised\nDelivery Date".
    const words = column.trim().split(/\s+/).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const label = new RegExp(`^\\s*${words.join('\\s*')}\\s*$`, 'i');
    const header = this.frame.locator(`[id="hdrRow${this.gridId}"] > td.JSGridHeaderCell`)
      .filter({ hasText: label });
    await expect(header, `Find one JDE grid column named "${column}"`).toHaveCount(1);
    const columnIndex = await header.getAttribute('colindex');
    // colindex is independent of DOM order and remains valid after horizontal scrolling.
    if (!columnIndex || !/^\d+$/.test(columnIndex)) {
      throw new Error(`JDE column "${column}" does not have a valid colindex.`);
    }

    await header.evaluate((element, gridId) => {
      // This callback runs inside the application iframe, so document refers to JDE.
      const body = document.getElementById(`jdeGridBack${gridId}`);
      const headings = document.getElementById(`jdeGridHeaderBack${gridId}`);
      if (!body || !headings) throw new Error(`Scrollbar not found for JDE grid ${gridId}.`);
      const cell = element.getBoundingClientRect();
      const viewport = headings.getBoundingClientRect();
      const left = cell.left - viewport.left;
      const right = cell.right - viewport.left;
      if (left < 0 || right > body.clientWidth) {
        // Center the column, clamping at both ends so scrollLeft stays within the grid.
        const target = headings.scrollLeft + left - (body.clientWidth - cell.width) / 2;
        body.scrollLeft = Math.max(0, Math.min(target, body.scrollWidth - body.clientWidth));
        // JDE listens on the data viewport and renders the newly exposed cells.
        body.dispatchEvent(new Event('scroll', { bubbles: true }));
      }
    }, this.gridId);

    // Setting scrollLeft starts JDE rendering asynchronously. Confirm the header has
    // moved into the viewport before looking for the corresponding editable cell.
    await expect.poll(() => header.evaluate((element, gridId) => {
      const viewport = document.getElementById(`jdeGridHeaderBack${gridId}`)!;
      const cell = element.getBoundingClientRect();
      const bounds = viewport.getBoundingClientRect();
      return cell.left >= bounds.left - 1 && cell.right <= bounds.left + viewport.clientWidth + 1;
    }, this.gridId), { message: `Scroll JDE grid to "${column}"`, timeout: 10_000 }).toBe(true);
    return columnIndex;
  }

  /** rowIndex is zero-based; pass the business header name rather than an nth-child selector. */
  async fillCell(rowIndex: number, column: string, value: string) {
    if (!Number.isInteger(rowIndex) || rowIndex < 0) throw new Error('JDE grid row index must be zero or greater.');
    const columnIndex = await this.scrollToColumn(column);
    const cell = this.frame.locator(`[id="G${this.gridId}_R${rowIndex}"] > td[colindex="${columnIndex}"]`);
    // Row IDs identify the actual line even when only the active row contains inputs.
    await expect(cell, `JDE row ${rowIndex + 1}, column "${column}"`).toBeVisible();
    // Inactive JDE rows contain display cells until a cell is clicked.
    await cell.click({ timeout: 15_000 });
    const input = cell.locator('.JSTextfield');
    await expect(input, `Editable JDE row ${rowIndex + 1}, column "${column}"`).toBeVisible();
    await input.fill(value, { timeout: 15_000 });
    // Commit the edit and trigger JDE's normal validation before the next cell.
    await input.press('Tab', { timeout: 15_000 });
  }

  async fillRow(rowIndex: number, values: JdeGridValue[]) {
    // Preserve caller order: quantity/UOM/item can affect defaults in later columns.
    for (const { column, value } of values) {
      await this.fillCell(rowIndex, column, value);
    }
  }
}
