// File role: Provides shared Playwright and JDE foundation behavior in grid.ts.

import { expect, type FrameLocator } from '@playwright/test';
import { JdeForm } from './form';
import { JdeMessageProcessor } from '../utils/jde_messages';

export type JdeGridColumn = string | { readonly cell_position: number };

export interface JdeGridValue {
  /** Visible header text, including spaces; wrapped header labels are normalized below. */
  column: JdeGridColumn;
  value: string;
}

export interface JdeGridRecord {
  row_id: string;
  values: Record<string, string>;
}

/** Edit virtualized JDE grids by stable column IDs, not the positions of visible cells. */
// Shared: Yes — use this grid helper from pages that read or edit JDE grids.
export class JdeGrid {
  constructor(private readonly frame: FrameLocator, private readonly grid_id = '0_1') {
    // IDs are interpolated into attribute selectors; reject unexpected selector syntax.
    if (!/^[\w.-]+$/.test(grid_id)) throw new Error(`Invalid JDE grid ID: ${grid_id}`);
  }

  /** Resolve one business column regardless of its position in a personalized layout. */
  async find_column(pattern: RegExp): Promise<string> {
    const headers = this.frame.locator(`[id="hdrRow${this.grid_id}"] > td.JSGridHeaderCell`);
    const match = headers.filter({ hasText: pattern });
    if (await match.count() !== 1) {
      throw new Error(`Cannot identify one column matching ${pattern} in JDE grid ${this.grid_id}; headings: ${JSON.stringify(await headers.allTextContents())}.`);
    }
    return (await match.innerText()).replace(/\s+/g, ' ').trim();
  }

  /** Read displayed values and active editors by semantic headers, never example numbers. */
  async read_records(columns: Record<string, RegExp>): Promise<JdeGridRecord[]> {
    const indexes: Record<string, string> = {};
    for (const [name, pattern] of Object.entries(columns)) {
      const header = this.frame.locator(`[id="hdrRow${this.grid_id}"] > td.JSGridHeaderCell`)
        .filter({ hasText: pattern });
      if (await header.count() !== 1) {
        const headings = await this.frame.locator(`[id="hdrRow${this.grid_id}"] > td.JSGridHeaderCell`).allTextContents();
        throw new Error(`Cannot identify one ${name} column in JDE grid ${this.grid_id}; headings: ${JSON.stringify(headings)}.`);
      }
      const index = await header.getAttribute('colindex');
      if (!index || !/^\d+$/.test(index)) throw new Error(`Invalid column index for ${name}.`);
      indexes[name] = index;
    }
    // JDE virtualizes horizontal columns. Reveal each requested column before
    // reading it and retain values already read before the next scroll.
    const records = new Map<string, JdeGridRecord>();
    for (const [name, index] of Object.entries(indexes)) {
      const header = this.frame.locator(`[id="hdrRow${this.grid_id}"] > td.JSGridHeaderCell[colindex="${index}"]`);
      await this.scroll_to_column((await header.innerText()).replace(/\s+/g, ' ').trim());
      const values = await this.frame.locator(`tr[id^="G${this.grid_id}_R"]`).evaluateAll((rows, index) => rows.map(row => {
        const cell = Array.from(row.children).find(cell => cell.getAttribute('colindex') === index) as HTMLElement | undefined;
        const input = cell?.querySelector<HTMLInputElement>('input:not([type="checkbox"]), textarea');
        return { row_id: row.id, value: (input ? input.value : cell?.innerText || '').replace(/\u00a0/g, ' ').trim() };
      }), index);
      for (const { row_id: row_id, value } of values) {
        const record = records.get(row_id) || { row_id: row_id, values: {} };
        record.values[name] = value;
        records.set(row_id, record);
      }
    }
    return [...records.values()];
  }

  /** Discover a grid without requiring an editor to be active after a saved document. */
  static async from_column(frame: FrameLocator, pattern: RegExp): Promise<{ grid: JdeGrid; row_index: number; column: string }> {
    const header = frame.locator('tr[id^="hdrRow"] > td.JSGridHeaderCell').filter({ hasText: pattern });
    await expect(header, `Find one grid column matching ${pattern}`).toHaveCount(1);
    const header_id = await header.locator('..').getAttribute('id');
    const grid_id = header_id?.match(/^hdrRow([\w.-]+)$/)?.[1];
    if (!grid_id) throw new Error('Cannot identify the entry grid from its column header.');
    const row = frame.locator(`tr[id^="G${grid_id}_R"]`).first();
    await expect(row, 'Wait for the first entry row').toBeVisible();
    const row_id = await row.getAttribute('id');
    const row_index = row_id?.match(/_R(\d+)$/)?.[1];
    if (row_index === undefined) throw new Error('Cannot identify the first entry row index.');
    const column = (await header.innerText()).replace(/\s+/g, ' ').trim();
    return { grid: new JdeGrid(frame, grid_id), row_index: Number(row_index), column };
  }

  /** Click a blank row to finish the preceding row and activate JDE's next editor. */
  async activate_cell(row_index: number, column: string) {
    if (!Number.isInteger(row_index) || row_index < 0) throw new Error('JDE grid row index must be zero or greater.');
    const form = new JdeForm(this.frame.owner().page());
    await form.wait_for_idle();
    const index = await this.scroll_to_column(column);
    const cell = this.frame.locator(`[id="G${this.grid_id}_R${row_index}"] > td[colindex="${index}"]`);
    await expect(cell, `Wait for JDE row ${row_index + 1}, column ${column}`).toBeVisible();
    await form.act(() => cell.click({ timeout: 15_000 }));
    await expect(cell.locator('.JSTextfield'), `Activate row ${row_index + 1}, column ${column}`).toBeVisible();
  }

  async is_cell_blank(row_index: number, column: string): Promise<boolean> {
    const label = new RegExp(`^\\s*${column.trim().split(/\s+/).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*')}\\s*$`, 'i');
    const header = this.frame.locator(`[id="hdrRow${this.grid_id}"] > td.JSGridHeaderCell`).filter({ hasText: label });
    if (await header.count() !== 1) return false;
    const index = await header.getAttribute('colindex');
    if (!index || !/^\d+$/.test(index)) return false;
    const cell = this.frame.locator(`[id="G${this.grid_id}_R${row_index}"] > td[colindex="${index}"]`);
    if (await cell.count() !== 1) return false;
    return cell.evaluate(element => {
      const input = element.querySelector<HTMLInputElement>('input:not([type="checkbox"])');
      return (input ? input.value : element.textContent || '').trim() === '';
    });
  }

  /** Reveal a header through the data viewport's scrollbar and return its JDE colindex. */
  async scroll_to_column(column: string): Promise<string> {
    // Escape regex punctuation and allow headers such as "Promised\nDelivery Date".
    const words = column.trim().split(/\s+/).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const label = new RegExp(`^\\s*${words.join('\\s*')}\\s*$`, 'i');
    const header = this.frame.locator(`[id="hdrRow${this.grid_id}"] > td.JSGridHeaderCell`)
      .filter({ hasText: label });
    await expect(header, `Find one JDE grid column named "${column}"`).toHaveCount(1);
    const column_index = await header.getAttribute('colindex');
    // colindex is independent of DOM order and remains valid after horizontal scrolling.
    if (!column_index || !/^\d+$/.test(column_index)) {
      throw new Error(`JDE column "${column}" does not have a valid colindex.`);
    }

    await header.evaluate((element, grid_id) => {
      const body = document.getElementById(`jdeGridBack${grid_id}`);
      const headings = document.getElementById(`jdeGridHeaderBack${grid_id}`);
      if (!body || !headings) throw new Error(`Scrollbar not found for JDE grid ${grid_id}.`);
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
    }, this.grid_id);

    // Native scrolling handles clipping ancestors, fixed panes, borders and headers
    // wider than the viewport. Full-header containment is not required to edit a cell.
    await header.scrollIntoViewIfNeeded({ timeout: 15_000 });
    return column_index;
  }

  /** row_index is zero-based; pass the business header name rather than an nth-child selector. */
  async fill_cell(row_index: number, column: JdeGridColumn, value: string) {
    const form = new JdeForm(this.frame.owner().page());
    await form.wait_for_idle();
    if (!Number.isInteger(row_index) || row_index < 0) throw new Error('JDE grid row index must be zero or greater.');
    const column_name = typeof column === 'string' ? column : await this.column_at_position(row_index, column.cell_position);
    const column_index = await this.scroll_to_column(column_name);
    const cell = this.frame.locator(`[id="G${this.grid_id}_R${row_index}"] > td[colindex="${column_index}"]`);
    // Row IDs identify the actual line even when only the active row contains inputs.
    await expect(cell, `JDE row ${row_index + 1}, column "${column_name}"`).toBeVisible();
    await cell.scrollIntoViewIfNeeded({ timeout: 15_000 });
    // Inactive JDE rows contain display cells until a cell is clicked.
    await cell.click({ timeout: 15_000 });
    const input = cell.locator('.JSTextfield');
    await expect(input, `Editable JDE row ${row_index + 1}, column "${column_name}"`).toBeVisible();
    await input.fill(value, { timeout: 15_000 });
    // Commit the edit and trigger JDE's normal validation before the next cell.
    await input.press('Tab', { timeout: 15_000 });
    await form.wait_for_idle();
    await new JdeMessageProcessor(form).abort_on_errors(`validate grid row ${row_index + 1}, ${column_name}`);
  }

  /** Resolve a recorded one-based cell position to its real JDE column header. */
  private async column_at_position(row_index: number, position: number): Promise<string> {
    if (!Number.isInteger(position) || position < 1) throw new Error('JDE cell position must be a positive integer.');
    const cell = this.frame.locator(`[id="G${this.grid_id}_R${row_index}"] > td:nth-child(${position})`);
    await expect(cell, `Find recorded cell ${position} on detail row ${row_index + 1}`).toHaveCount(1);
    const column_index = await cell.getAttribute('colindex');
    if (!column_index || !/^\d+$/.test(column_index)) {
      throw new Error(`Recorded cell ${position} does not expose a valid JDE colindex.`);
    }
    const header = this.frame.locator(`[id="hdrRow${this.grid_id}"] > td.JSGridHeaderCell[colindex="${column_index}"]`);
    await expect(header, `Resolve the header for recorded cell ${position}`).toHaveCount(1);
    const name = (await header.innerText()).replace(/\s+/g, ' ').trim();
    if (!name) throw new Error(`Recorded cell ${position} has no JDE column header.`);
    return name;
  }

  async fill_row(row_index: number, values: JdeGridValue[]) {
    // Preserve caller order: quantity/UOM/item can affect defaults in later columns.
    for (const { column, value } of values) {
      await this.fill_cell(row_index, column, value);
    }
  }
}
