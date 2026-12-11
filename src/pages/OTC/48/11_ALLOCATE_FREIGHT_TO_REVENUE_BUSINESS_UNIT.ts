import { expect, type Page } from '@playwright/test';
import { otc48Config } from '../../../config/OTC/48.config';
import { BatchReport, JdePopupForm, reportNumbers } from '../../../common/form';
import { FastpathPage } from '../../../utils/Fastpath';

/** Use the attachment's criterion rows; field labels guard personalized versions. */
export class AllocateFreightToRevenueBusinessUnitPage {
  constructor(private readonly mainPage: Page) {}

  async run(input: FreightReportInputs, close = true, orderNumbers?: readonly string[]) {
    if (!/^\d+$/.test(input.orderNumber) || [input.originalOrderType, input.bp, input.of].some(value => typeof value !== 'string')) {
      throw new Error('Read all F4981 report inputs before submitting the freight reports.');
    }
    if (orderNumbers) reportNumbers(orderNumbers, 'Freight allocation orders');
    const reports = new BatchReport(this.mainPage);
    return { input, ...(orderNumbers ? { orderNumbers } : {}), ...await reports.run(otc48Config.allocateFreight, [
      // F4981's short grid headings differ from Batch Versions' data dictionary labels.
      { row: [1, 2, 3], field: /\(F4981\)\s*\(BLPB\)/i, value: input.bp, literalButton: true },
      { row: [1, 2, 3], field: /\(F4981\)\s*\(OVFH\)/i, value: input.of, literalButton: true },
      { row: [1, 2, 3], field: /\(F4981\)\s*\(ODCT\)/i, value: input.originalOrderType, literalButton: true },
      { row: 4, field: /\(F4981\)\s*\(DOCO\)/i, value: input.orderNumber, values: orderNumbers, selectField: true, comparison: '0' },
    ], close) };
  }

  async runMany(inputs: readonly FreightReportInputs[], close = true) {
    reportNumbers(inputs.map(input => input.orderNumber), 'Freight allocation orders');
    if (inputs.some(input => [input.bp, input.of, input.originalOrderType].some(value => typeof value !== 'string'))) {
      throw new Error('Read all F4981 flags and original types before allocating freight.');
    }
    const groups = new Map<string, FreightReportInputs[]>();
    for (const input of inputs) {
      const key = JSON.stringify([input.bp, input.of, input.originalOrderType]);
      groups.set(key, [...(groups.get(key) || []), input]);
    }
    const results = [];
    for (const [index, group] of [...groups.values()].entries()) {
      results.push(await this.run(group[0], close && index === groups.size - 1,
        group.length > 1 ? group.map(input => input.orderNumber) : undefined));
    }
    return results;
  }
}

export interface FreightReportInputs {
  orderNumber: string;
  bp: string;
  of: string;
  originalOrderType: string;
}

/** Keep one filtered inquiry in the secondary session; close only its owned popups. */
export class FreightReportInputsPage {
  private selector?: Page;
  private results?: Page;

  constructor(private readonly secondaryPage: Page) {}

  async read(orderNumber: string, closeAfter = true): Promise<FreightReportInputs> {
    if (!/^\d+$/.test(orderNumber)) throw new Error('F4981 lookup requires the current sales order number.');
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
      await form.act(() => filter.fill(orderNumber));
      await form.messages.checkAction(() => form.query('Find (Ctrl+Alt+I)'), 'find freight report inputs');
      await expect(filter).toHaveValue(orderNumber);
      await waitForFreightRecord(results, orderNumber);
      const values = await readFirstFreightRecord(results);
      if (values.orderNumber.replace(/^0+(?=\d)/, '') !== orderNumber.replace(/^0+(?=\d)/, '')) {
        throw new Error(`F4981 first row belongs to order ${values.orderNumber}, expected ${orderNumber}.`);
      }
      return { ...values, orderNumber };
    } catch (error) {
      failed = true;
      throw error;
    } finally {
      if (closeAfter || failed) {
        try { await this.close(); }
        catch (error) {
          if (!failed) throw error;
          console.error('[F4981] Popup cleanup also failed after the lookup error.', error);
        }
      }
    }
  }

  private async open(): Promise<Page> {
    if (this.results) {
      if (this.results.isClosed()) throw new Error('The active F4981 inquiry was closed before all order lookups completed.');
      console.info('[F4981] Reusing the open inquiry for the next sales order.');
      return this.results;
    }
    const { application, table } = otc48Config.freightReportInputs;
    const selector = this.selector = await new FastpathPage(this.secondaryPage).openPopup(application);
    const selection = new JdePopupForm(selector);
    await selection.act(() => selector.locator('#table').check());
    await selection.act(() => selector.locator('#tableName').fill(table));
    const opened = (popup: Page) => { this.results = popup; };
    selector.on('popup', opened);
    try {
      await selection.messages.actionAndContinue(() => selection.submitButton('OK'),
        async () => this.results !== undefined, 'open F4981 table results');
    } finally {
      selector.off('popup', opened);
    }
    if (!this.results) throw new Error('F4981 results popup did not open.');
    return this.results;
  }

  async close() {
    const selector = this.selector;
    if (!selector) return;
    // Catch owned children even if opening the result failed partway through.
    const children = await Promise.all(this.secondaryPage.context().pages().map(async page => ({ page, opener: await page.opener() })));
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
async function waitForFreightRecord(page: Page, orderNumber: string) {
  const form = new JdePopupForm(page);
  const filter = page.getByRole('textbox', { name: 'Order Number', exact: true });
  const headers = page.locator('tr[id^="hdrRow"] > td.JSGridHeaderCell').filter({ hasText: /^\s*B\s*P\s*$/i });
  await expect(headers, 'Identify the F4981 result grid before waiting for records').toHaveCount(1);
  const gridId = (await headers.locator('..').getAttribute('id'))?.match(/^hdrRow([\w.-]+)$/)?.[1];
  if (!gridId) throw new Error('Cannot identify the F4981 results grid.');
  const rows = page.locator(`tr[id^="G${gridId}_R"]`);
  const empty = page.getByText(/^\s*No\s+records\s+found\.?\s*$/i).filter({ visible: true });
  let refresh = false;
  const { resultsTimeoutMs, refreshIntervalMs } = otc48Config.freightReportInputs;
  const deadline = Date.now() + resultsTimeoutMs;
  while (Date.now() < deadline) {
    await form.waitForIdle();
    await form.messages.abortOnErrors('wait for F4981 report inputs');
    await expect(filter, 'Keep F4981 scoped to the current sales order').toHaveValue(orderNumber);
    if (await rows.first().isVisible()) return;
    // Only refresh an explicitly empty inquiry. An unsettled response is read
    // again without replaying Find, and the report submission is never repeated.
    if (await empty.count() > 0) {
      if (refresh) {
        await form.messages.checkAction(() => form.query('Find (Ctrl+Alt+I)'), 'refresh pending F4981 report inputs');
        await expect(filter).toHaveValue(orderNumber);
        if (await rows.first().isVisible()) return;
      } else {
        console.info(`[F4981] No records yet for order ${orderNumber}; refreshing this inquiry for up to ${resultsTimeoutMs / 1000}s while Freight Update may still be processing.`);
        refresh = true;
      }
    }
    const remaining = deadline - Date.now();
    if (remaining > 0) await page.waitForTimeout(Math.min(refreshIntervalMs, remaining));
  }
  throw new Error(`F4981 has no ready result for order ${orderNumber} within ${resultsTimeoutMs / 1000}s. Check the R4981 job status/output; allocation and preference were not submitted.`);
}

/** Use semantic colindex headers, preserving the first record across horizontal scrolling. */
export async function readFirstFreightRecord(page: Page): Promise<FreightReportInputs> {
  const headers = page.locator('tr[id^="hdrRow"] > td.JSGridHeaderCell');
  const bp = headers.filter({ hasText: /^\s*B\s*P\s*$/i });
  await expect(bp, 'Find the F4981 BP column').toHaveCount(1);
  const headerId = await bp.locator('..').getAttribute('id');
  const gridId = headerId?.match(/^hdrRow([\w.-]+)$/)?.[1];
  if (!gridId) throw new Error('Cannot identify the F4981 results grid.');
  const row = page.locator(`tr[id^="G${gridId}_R"]`).first();
  await expect(row, 'Wait for the first F4981 result').toBeVisible();
  const rowId = await row.getAttribute('id');
  const values: Record<string, string> = {};
  const columns = {
    orderNumber: /^\s*Order\s*Number\s*$/i,
    bp: /^\s*B\s*P\s*$/i,
    of: /^\s*O\s*F\s*$/i,
    originalOrderType: /^\s*Orig(?:inal)?\s*(?:Do(?:c(?:ument)?)?|Order)\s*Ty(?:pe)?\s*$/i,
  };
  const form = new JdePopupForm(page);
  // Resolve every source column before scrolling can virtualize its heading.
  const headings = await page.locator(`[id="hdrRow${gridId}"] > td.JSGridHeaderCell`).evaluateAll(cells => cells.map(cell => ({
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
    const header = page.locator(`[id="hdrRow${gridId}"] > td.JSGridHeaderCell[colindex="${index}"]`);
    await form.act(async () => {
      await header.evaluate((element, gridId) => {
        const body = document.getElementById(`jdeGridBack${gridId}`);
        if (!body) throw new Error('F4981 grid viewport is missing.');
        body.scrollLeft = (element as HTMLElement).offsetLeft;
        body.dispatchEvent(new Event('scroll', { bubbles: true }));
      }, gridId);
      await header.scrollIntoViewIfNeeded();
    });
    await expect(row).toHaveAttribute('id', rowId!);
    const cell = row.locator(`:scope > td[colindex="${index}"]`);
    await expect(cell).toHaveCount(1);
    values[key] = await cell.evaluate(element => {
      const input = element.querySelector<HTMLInputElement>('input:not([type="checkbox"])');
      return (input ? input.value : (element as HTMLElement).innerText).trim();
    });
    if (!values[key] && key === 'orderNumber') throw new Error('F4981 first-row Order Number is blank; no report will be submitted.');
  }
  console.info(`[F4981] First-row report inputs: ${JSON.stringify(Object.fromEntries(Object.entries(sources).map(([key, source]) => [key, { ...source, value: values[key] }])))}.`);
  return { orderNumber: values.orderNumber, bp: values.bp, of: values.of, originalOrderType: values.originalOrderType };
}
