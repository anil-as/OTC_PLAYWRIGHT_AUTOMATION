// File role: Implements JDE page interactions for the OTC48 process in 11_allocate_freight_to_revenue_business_unit.ts.

import { expect, type Page } from '@playwright/test';
import { otc48_config } from '../../../config/otc/48.config';
import { BatchReport, JdePopupForm, report_numbers } from '../../../common/form';
import { FastpathPage } from '../../../utils/fastpath';

/** Use the attachment's criterion rows; field labels guard personalized versions. */
export class AllocateFreightToRevenueBusinessUnitPage {
  constructor(private readonly main_page: Page) {}

  /** Bind F4981 flags and original type by operand labels, then submit allocation for the current order. */
  async run(input: FreightReportInputs, close = true, order_numbers?: readonly string[]) {
    if (!/^\d+$/.test(input.order_number) || [input.original_order_type, input.bp, input.of].some(value => typeof value !== 'string')) {
      throw new Error('Read all F4981 report inputs before submitting the freight reports.');
    }
    if (order_numbers) report_numbers(order_numbers, 'Freight allocation orders');
    const reports = new BatchReport(this.main_page);
    return { input, ...(order_numbers ? { order_numbers: order_numbers } : {}), ...await reports.run(otc48_config.allocate_freight, [
      // F4981's short grid headings differ from Batch Versions' data dictionary labels.
      { row: [1, 2, 3], field: /\(F4981\)\s*\(BLPB\)/i, value: input.bp, literal_button: true },
      { row: [1, 2, 3], field: /\(F4981\)\s*\(OVFH\)/i, value: input.of, literal_button: true },
      { row: [1, 2, 3], field: /\(F4981\)\s*\(ODCT\)/i, value: input.original_order_type, literal_button: true },
      { row: 4, field: /\(F4981\)\s*\(DOCO\)/i, value: input.order_number, values: order_numbers, select_field: true, comparison: '0' },
    ], close) };
  }

  /** Group orders by identical flags/type so each allocation retains the correct source values. */
  async run_many(inputs: readonly FreightReportInputs[], close = true) {
    report_numbers(inputs.map(input => input.order_number), 'Freight allocation orders');
    if (inputs.some(input => [input.bp, input.of, input.original_order_type].some(value => typeof value !== 'string'))) {
      throw new Error('Read all F4981 flags and original types before allocating freight.');
    }
    const groups = new Map<string, FreightReportInputs[]>();
    for (const input of inputs) {
      const key = JSON.stringify([input.bp, input.of, input.original_order_type]);
      groups.set(key, [...(groups.get(key) || []), input]);
    }
    const results = [];
    for (const [index, group] of [...groups.values()].entries()) {
      results.push(await this.run(group[0], close && index === groups.size - 1,
        group.length > 1 ? group.map(input => input.order_number) : undefined));
    }
    return results;
  }
}

export interface FreightReportInputs {
  order_number: string;
  bp: string;
  of: string;
  original_order_type: string;
}

/** Keep one filtered inquiry in the secondary session; close only its owned popups. */
export class FreightReportInputsPage {
  private selector?: Page;
  private results?: Page;

  constructor(private readonly secondary_page: Page) {}

  /** Poll one owned F4981 inquiry for a matching order row; preserve valid blank flags and original type. */
  async read(order_number: string, close_after = true): Promise<FreightReportInputs> {
    if (!/^\d+$/.test(order_number)) throw new Error('F4981 lookup requires the current sales order number.');
    let failed = false;
    try {
      const results = await this.open();
      const form = new JdePopupForm(results);
      const filter = results.getByRole('textbox', { name: 'Order Number', exact: true });
      // Reset horizontal scrolling so virtualized headers can be resolved for this order.
      await form.act(() => results.locator('[id^="jdeGridBack"]').evaluateAll(elements => {
        for (const element of elements) {
          element.scrollLeft = 0;
          element.dispatchEvent(new Event('scroll', { bubbles: true }));
        }
      }));
      await form.act(() => filter.fill(order_number));
      await form.messages.check_action(() => form.query('Find (Ctrl+Alt+I)'), 'find freight report inputs');
      await expect(filter).toHaveValue(order_number);
      await wait_for_freight_record(results, order_number);
      const values = await read_first_freight_record(results);
      if (values.order_number.replace(/^0+(?=\d)/, '') !== order_number.replace(/^0+(?=\d)/, '')) {
        throw new Error(`F4981 first row belongs to order ${values.order_number}, expected ${order_number}.`);
      }
      return { ...values, order_number: order_number };
    } catch (error) {
      failed = true;
      throw error;
    } finally {
      if (close_after || failed) {
        try { await this.close(); }
        catch (error) {
          if (!failed) throw error;
          console.error('[F4981] Popup cleanup also failed after the lookup error.', error);
        }
      }
    }
  }

  /** Open owned Data Browser windows for the configured freight table. */
  private async open(): Promise<Page> {
    if (this.results) {
      if (this.results.isClosed()) throw new Error('The active F4981 inquiry was closed before all order lookups completed.');
      console.info('[F4981] Reusing the open inquiry for the next sales order.');
      return this.results;
    }
    const { application, table } = otc48_config.freight_report_inputs;
    const selector = this.selector = await new FastpathPage(this.secondary_page).open_popup(application);
    const selection = new JdePopupForm(selector);
    await selection.act(() => selector.locator('#table').check());
    await selection.act(() => selector.locator('#tableName').fill(table));
    const opened = (popup: Page) => { this.results = popup; };
    selector.on('popup', opened);
    try {
      await selection.messages.action_and_continue(() => selection.submit_button('OK'),
        async () => this.results !== undefined, 'open F4981 table results');
    } finally {
      selector.off('popup', opened);
    }
    if (!this.results) throw new Error('F4981 results popup did not open.');
    return this.results;
  }

  /** Close only popups owned by this F4981 lookup. */
  async close() {
    const selector = this.selector;
    if (!selector) return;
    // Catch owned children even if opening the result failed partway through.
    const children = await Promise.all(this.secondary_page.context().pages().map(async page => ({ page, opener: await page.opener() })));
    const owned = new Set(children.filter(child => child.opener === selector).map(child => child.page));
    if (this.results) owned.add(this.results);
    const closed = await Promise.allSettled([...owned].filter(page => !page.isClosed()).map(page => page.close()));
    const failures = closed.filter(result => result.status === 'rejected');
    try { if (!selector.isClosed()) await selector.close(); }
    catch (error) { failures.push({ status: 'rejected', reason: error }); }
    this.results = undefined;
    this.selector = undefined;
    if (failures.length) throw new AggregateError(failures.map(result => result.reason), 'F4981 popup cleanup failed.');
  }
}

/** R4981 submission acknowledgement can precede its F4981 rows becoming available. */
async function wait_for_freight_record(page: Page, order_number: string) {
  const form = new JdePopupForm(page);
  const filter = page.getByRole('textbox', { name: 'Order Number', exact: true });
  const headers = page.locator('tr[id^="hdrRow"] > td.JSGridHeaderCell').filter({ hasText: /^\s*B\s*P\s*$/i });
  await expect(headers, 'Identify the F4981 result grid before waiting for records').toHaveCount(1);
  const grid_id = (await headers.locator('..').getAttribute('id'))?.match(/^hdrRow([\w.-]+)$/)?.[1];
  if (!grid_id) throw new Error('Cannot identify the F4981 results grid.');
  const rows = page.locator(`tr[id^="G${grid_id}_R"]`);
  const empty = page.getByText(/^\s*No\s+records\s+found\.?\s*$/i).filter({ visible: true });
  let refresh = false;
  const { results_timeout_ms: results_timeout_ms, refresh_interval_ms: refresh_interval_ms } = otc48_config.freight_report_inputs;
  const deadline = Date.now() + results_timeout_ms;
  while (Date.now() < deadline) {
    await form.wait_for_idle();
    await form.messages.abort_on_errors('wait for F4981 report inputs');
    await expect(filter, 'Keep F4981 scoped to the current sales order').toHaveValue(order_number);
    if (await rows.first().isVisible()) return;
    // Only refresh an explicitly empty inquiry. An unsettled response is read
    // again without replaying Find, and the report submission is never repeated.
    if (await empty.count() > 0) {
      if (refresh) {
        await form.messages.check_action(() => form.query('Find (Ctrl+Alt+I)'), 'refresh pending F4981 report inputs');
        await expect(filter).toHaveValue(order_number);
        if (await rows.first().isVisible()) return;
      } else {
        console.info(`[F4981] No records yet for order ${order_number}; refreshing this inquiry for up to ${results_timeout_ms / 1000}s while Freight Update may still be processing.`);
        refresh = true;
      }
    }
    const remaining = deadline - Date.now();
    if (remaining > 0) await page.waitForTimeout(Math.min(refresh_interval_ms, remaining));
  }
  throw new Error(`F4981 has no ready result for order ${order_number} within ${results_timeout_ms / 1000}s. Check the R4981 job status/output; allocation and preference were not submitted.`);
}

/** Use semantic colindex headers, preserving the first record across horizontal scrolling. */
export async function read_first_freight_record(page: Page): Promise<FreightReportInputs> {
  const headers = page.locator('tr[id^="hdrRow"] > td.JSGridHeaderCell');
  const bp = headers.filter({ hasText: /^\s*B\s*P\s*$/i });
  await expect(bp, 'Find the F4981 BP column').toHaveCount(1);
  const header_id = await bp.locator('..').getAttribute('id');
  const grid_id = header_id?.match(/^hdrRow([\w.-]+)$/)?.[1];
  if (!grid_id) throw new Error('Cannot identify the F4981 results grid.');
  const row = page.locator(`tr[id^="G${grid_id}_R"]`).first();
  await expect(row, 'Wait for the first F4981 result').toBeVisible();
  const row_id = await row.getAttribute('id');
  const values: Record<string, string> = {};
  const columns = {
    order_number: /^\s*Order\s*Number\s*$/i,
    bp: /^\s*B\s*P\s*$/i,
    of: /^\s*O\s*F\s*$/i,
    original_order_type: /^\s*Orig(?:inal)?\s*(?:Do(?:c(?:ument)?)?|Order)\s*Ty(?:pe)?\s*$/i,
  };
  const form = new JdePopupForm(page);
  // Resolve every source column before scrolling can virtualize its heading.
  const headings = await page.locator(`[id="hdrRow${grid_id}"] > td.JSGridHeaderCell`).evaluateAll(cells => cells.map(cell => ({
    label: (cell as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), index: cell.getAttribute('colindex'),
  })));
  const sources: Record<string, { label: string; index: string }> = {};
  for (const [key, pattern] of Object.entries(columns)) {
    const matches = headings.filter(heading => pattern.test(heading.label));
    const count = matches.length;
    if (count !== 1) {
      throw new Error(`F4981 requires exactly one ${key} column (${pattern}); found ${count}. Available columns: ${JSON.stringify(headings)}. A missing field cannot be treated as a blank value or replaced with another column.`);
    }
    const { index, label } = matches[0];
    if (!index || !/^\d+$/.test(index)) throw new Error(`F4981 ${key} column has no valid colindex.`);
    sources[key] = { label, index };
  }
  for (const [key, { index }] of Object.entries(sources)) {
    const header = page.locator(`[id="hdrRow${grid_id}"] > td.JSGridHeaderCell[colindex="${index}"]`);
    await form.act(async () => {
      await header.evaluate((element, grid_id) => {
        const body = document.getElementById(`jdeGridBack${grid_id}`);
        if (!body) throw new Error('F4981 grid viewport is missing.');
        body.scrollLeft = (element as HTMLElement).offsetLeft;
        body.dispatchEvent(new Event('scroll', { bubbles: true }));
      }, grid_id);
      await header.scrollIntoViewIfNeeded();
    });
    await expect(row).toHaveAttribute('id', row_id!);
    const cell = row.locator(`:scope > td[colindex="${index}"]`);
    await expect(cell).toHaveCount(1);
    values[key] = await cell.evaluate(element => {
      const input = element.querySelector<HTMLInputElement>('input:not([type="checkbox"])');
      return (input ? input.value : (element as HTMLElement).innerText).trim();
    });
    if (!values[key] && key === 'order_number') throw new Error('F4981 first-row Order Number is blank; no report will be submitted.');
  }
  console.info(`[F4981] First-row report inputs: ${JSON.stringify(Object.fromEntries(Object.entries(sources).map(([key, source]) => [key, { ...source, value: values[key] }])))}.`);
  return { order_number: values.order_number, bp: values.bp, of: values.of, original_order_type: values.original_order_type };
}
