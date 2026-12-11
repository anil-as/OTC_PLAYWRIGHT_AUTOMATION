import { expect, type FrameLocator } from '@playwright/test';
import { JdeForm } from './form';
import { JdeMessageProcessor } from '../utils/jdeMessages';

export type JdeGridColumn = string | { readonly cellPosition: number };

export interface JdeGridValue {
  /** Visible header text, including spaces; wrapped header labels are normalized below. */
  column: JdeGridColumn;
  value: string;
}

export interface JdeGridRecord {
  rowId: string;
  values: Record<string, string>;
}

/** Edit virtualized JDE grids by stable column IDs, not the positions of visible cells. */
export class JdeGrid {
  constructor(private readonly frame: FrameLocator, private readonly gridId = '0_1') {
    // IDs are interpolated into attribute selectors; reject unexpected selector syntax.
    if (!/^[\w.-]+$/.test(gridId)) throw new Error(`Invalid JDE grid ID: ${gridId}`);
  }

  /** Resolve one business column regardless of its position in a personalized layout. */
  async findColumn(pattern: RegExp): Promise<string> {
    const headers = this.frame.locator(`[id="hdrRow${this.gridId}"] > td.JSGridHeaderCell`);
    const match = headers.filter({ hasText: pattern });
    if (await match.count() !== 1) {
      throw new Error(`Cannot identify one column matching ${pattern} in JDE grid ${this.gridId}; headings: ${JSON.stringify(await headers.allTextContents())}.`);
    }
    return (await match.innerText()).replace(/\s+/g, ' ').trim();
  }

  /** Read displayed values and active editors by semantic headers, never example numbers. */
  async readRecords(columns: Record<string, RegExp>): Promise<JdeGridRecord[]> {
    const indexes: Record<string, string> = {};
    for (const [name, pattern] of Object.entries(columns)) {
      const header = this.frame.locator(`[id="hdrRow${this.gridId}"] > td.JSGridHeaderCell`)
        .filter({ hasText: pattern });
      if (await header.count() !== 1) {
        const headings = await this.frame.locator(`[id="hdrRow${this.gridId}"] > td.JSGridHeaderCell`).allTextContents();
        throw new Error(`Cannot identify one ${name} column in JDE grid ${this.gridId}; headings: ${JSON.stringify(headings)}.`);
      }
      const index = await header.getAttribute('colindex');
      if (!index || !/^\d+$/.test(index)) throw new Error(`Invalid column index for ${name}.`);
      indexes[name] = index;
    }
    // JDE virtualizes horizontal columns. Reveal each requested column before
    // reading it and retain values already read before the next scroll.
    const records = new Map<string, JdeGridRecord>();
    for (const [name, index] of Object.entries(indexes)) {
      const header = this.frame.locator(`[id="hdrRow${this.gridId}"] > td.JSGridHeaderCell[colindex="${index}"]`);
      await this.scrollToColumn((await header.innerText()).replace(/\s+/g, ' ').trim());
      const values = await this.frame.locator(`tr[id^="G${this.gridId}_R"]`).evaluateAll((rows, index) => rows.map(row => {
        const cell = Array.from(row.children).find(cell => cell.getAttribute('colindex') === index) as HTMLElement | undefined;
        const input = cell?.querySelector<HTMLInputElement>('input:not([type="checkbox"]), textarea');
        return { rowId: row.id, value: (input ? input.value : cell?.innerText || '').replace(/\u00a0/g, ' ').trim() };
      }), index);
      for (const { rowId, value } of values) {
        const record = records.get(rowId) || { rowId, values: {} };
        record.values[name] = value;
        records.set(rowId, record);
      }
    }
    return [...records.values()];
  }

  /** Discover a grid without requiring an editor to be active after a saved document. */
  static async fromColumn(frame: FrameLocator, pattern: RegExp): Promise<{ grid: JdeGrid; rowIndex: number; column: string }> {
    const header = frame.locator('tr[id^="hdrRow"] > td.JSGridHeaderCell').filter({ hasText: pattern });
    await expect(header, `Find one grid column matching ${pattern}`).toHaveCount(1);
    const headerId = await header.locator('..').getAttribute('id');
    const gridId = headerId?.match(/^hdrRow([\w.-]+)$/)?.[1];
    if (!gridId) throw new Error('Cannot identify the entry grid from its column header.');
    const row = frame.locator(`tr[id^="G${gridId}_R"]`).first();
    await expect(row, 'Wait for the first entry row').toBeVisible();
    const rowId = await row.getAttribute('id');
    const rowIndex = rowId?.match(/_R(\d+)$/)?.[1];
    if (rowIndex === undefined) throw new Error('Cannot identify the first entry row index.');
    const column = (await header.innerText()).replace(/\s+/g, ' ').trim();
    return { grid: new JdeGrid(frame, gridId), rowIndex: Number(rowIndex), column };
  }

  /** Click a blank row to finish the preceding row and activate JDE's next editor. */
  async activateCell(rowIndex: number, column: string) {
    if (!Number.isInteger(rowIndex) || rowIndex < 0) throw new Error('JDE grid row index must be zero or greater.');
    const form = new JdeForm(this.frame.owner().page());
    await form.waitForIdle();
    const index = await this.scrollToColumn(column);
    const cell = this.frame.locator(`[id="G${this.gridId}_R${rowIndex}"] > td[colindex="${index}"]`);
    await expect(cell, `Wait for JDE row ${rowIndex + 1}, column ${column}`).toBeVisible();
    await form.act(() => cell.click({ timeout: 15_000 }));
    await expect(cell.locator('.JSTextfield'), `Activate row ${rowIndex + 1}, column ${column}`).toBeVisible();
  }

  async isCellBlank(rowIndex: number, column: string): Promise<boolean> {
    const label = new RegExp(`^\\s*${column.trim().split(/\s+/).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*')}\\s*$`, 'i');
    const header = this.frame.locator(`[id="hdrRow${this.gridId}"] > td.JSGridHeaderCell`).filter({ hasText: label });
    if (await header.count() !== 1) return false;
    const index = await header.getAttribute('colindex');
    if (!index || !/^\d+$/.test(index)) return false;
    const cell = this.frame.locator(`[id="G${this.gridId}_R${rowIndex}"] > td[colindex="${index}"]`);
    if (await cell.count() !== 1) return false;
    return cell.evaluate(element => {
      const input = element.querySelector<HTMLInputElement>('input:not([type="checkbox"])');
      return (input ? input.value : element.textContent || '').trim() === '';
    });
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
      const body = document.getElementById(`jdeGridBack${gridId}`);
      const headings = document.getElementById(`jdeGridHeaderBack${gridId}`);
      if (!body || !headings) throw new Error(`Scrollbar not found for JDE grid ${gridId}.`);
      if (headings.contains(element)) {
        // A header's logical table offset survives native scrolling and JDE's
        // translated headers. Frozen headers outside this pane stay untouched.
        const cell = element as HTMLElement;
        const target = Math.max(0, Math.min(
          cell.offsetLeft + cell.offsetWidth / 2 - body.clientWidth / 2,
          body.scrollWidth - body.clientWidth,
        ));
        body.scrollLeft = target;
        // JDE uses the data viewport's scroll event to render virtual columns.
        body.dispatchEvent(new Event('scroll', { bubbles: true }));
      }
    }, this.gridId);

    // Native scrolling handles clipping ancestors, fixed panes, borders and headers
    // wider than the viewport. Full-header containment is not required to edit a cell.
    await header.scrollIntoViewIfNeeded({ timeout: 15_000 });
    return columnIndex;
  }

  /** rowIndex is zero-based; pass the business header name rather than an nth-child selector. */
  async fillCell(rowIndex: number, column: JdeGridColumn, value: string) {
    const form = new JdeForm(this.frame.owner().page());
    await form.waitForIdle();
    if (!Number.isInteger(rowIndex) || rowIndex < 0) throw new Error('JDE grid row index must be zero or greater.');
    const columnName = typeof column === 'string' ? column : await this.columnAtPosition(rowIndex, column.cellPosition);
    const columnIndex = await this.scrollToColumn(columnName);
    const cell = this.frame.locator(`[id="G${this.gridId}_R${rowIndex}"] > td[colindex="${columnIndex}"]`);
    // Row IDs identify the actual line even when only the active row contains inputs.
    await expect(cell, `JDE row ${rowIndex + 1}, column "${columnName}"`).toBeVisible();
    await cell.scrollIntoViewIfNeeded({ timeout: 15_000 });
    // Inactive JDE rows contain display cells until a cell is clicked.
    await cell.click({ timeout: 15_000 });
    const input = cell.locator('.JSTextfield');
    await expect(input, `Editable JDE row ${rowIndex + 1}, column "${columnName}"`).toBeVisible();
    await input.fill(value, { timeout: 15_000 });
    // Commit the edit and trigger JDE's normal validation before the next cell.
    await input.press('Tab', { timeout: 15_000 });
    await form.waitForIdle();
    await new JdeMessageProcessor(form).abortOnErrors(`validate grid row ${rowIndex + 1}, ${columnName}`);
  }

  /** Resolve a recorded one-based cell position to its real JDE column header. */
  private async columnAtPosition(rowIndex: number, position: number): Promise<string> {
    if (!Number.isInteger(position) || position < 1) throw new Error('JDE cell position must be a positive integer.');
    const cell = this.frame.locator(`[id="G${this.gridId}_R${rowIndex}"] > td:nth-child(${position})`);
    await expect(cell, `Find recorded cell ${position} on detail row ${rowIndex + 1}`).toHaveCount(1);
    const columnIndex = await cell.getAttribute('colindex');
    if (!columnIndex || !/^\d+$/.test(columnIndex)) {
      throw new Error(`Recorded cell ${position} does not expose a valid JDE colindex.`);
    }
    const header = this.frame.locator(`[id="hdrRow${this.gridId}"] > td.JSGridHeaderCell[colindex="${columnIndex}"]`);
    await expect(header, `Resolve the header for recorded cell ${position}`).toHaveCount(1);
    const name = (await header.innerText()).replace(/\s+/g, ' ').trim();
    if (!name) throw new Error(`Recorded cell ${position} has no JDE column header.`);
    return name;
  }

  async fillRow(rowIndex: number, values: JdeGridValue[]) {
    // Preserve caller order: quantity/UOM/item can affect defaults in later columns.
    for (const { column, value } of values) {
      await this.fillCell(rowIndex, column, value);
    }
  }
}
