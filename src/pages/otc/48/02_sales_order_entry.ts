// File role: Implements JDE page interactions for the OTC48 process in 02_sales_order_entry.ts.

import { expect, type Page } from '@playwright/test';
import { otc48_config, type SalesOrderTestData } from '../../../config/otc/48.config';
import { JdeForm } from '../../../common/form';
import { JdeGrid } from '../../../common/grid';
import { jde_locators, sales_order_locators } from '../../../common/locators';
import { FastpathPage } from '../../../utils/fastpath';
import { calculate_promised_delivery_date } from '../../../utils/dates';
import { JdeMessageProcessor, is_jde_navigation_interruption, type JdeMessages } from '../../../utils/jde_messages';
import type { LotRequirement } from '../../../utils/lot_preparation';

export interface SalesOrderResult {
  order_number: string;
  order_date: string;
  promised_delivery_date: string;
  hold_codes: string[];
}

/**
 * P42101 order entry: Excel header -> header confirmation -> optional templates
 * -> calculated delivery date -> detail lines -> submit -> capture created order.
 * Core JDE forms, grids, locators and session live in common/; shared helpers live in utils/.
 */
export class SalesOrderEntryPage {
  private readonly form: JdeForm;
  private readonly grid: JdeGrid;
  private readonly messages: JdeMessageProcessor;
  private order_date = '';
  private promised_delivery_date = '';
  private previous_order = '';
  private application_open = false;
  private next_header_order?: string;
  private readonly holds: SalesOrderHoldTracker;

  constructor(private readonly page: Page, on_hold_identified?: (code: string) => Promise<void>, private readonly before_lot_entry?: (requirement: LotRequirement) => Promise<void>, private readonly before_order_submit?: () => Promise<void>) {
    this.form = new JdeForm(page);
    this.grid = new JdeGrid(this.form.frame, sales_order_locators.grid_id);
    this.holds = new SalesOrderHoldTracker(this.form, on_hold_identified);
    this.messages = new JdeMessageProcessor(this.form, messages => this.holds.capture(messages));
  }

  /** Enter header and ready lot details, await preparation, and submit the order once. */
  async enter_sales_order(data: SalesOrderTestData, close_after = true) {
    const { application, version } = otc48_config.sales_order_entry;
    if (this.application_open) {
      if (!this.next_header_order) throw new Error('Sales Order Entry has an unfinished or unacknowledged order; stopped without reopening or submitting it again.');
      await this.prepare_next_header(this.next_header_order);
      this.reset_order();
      console.info(`[Sales Order Entry] Reusing Order Header Revisions for TestNo ${data.test_no}.`);
    } else {
      await this.open(application, version);
    }
    this.next_header_order = undefined;
    await this.enter_header(data.header);
    await this.save_header();
    await this.calculate_delivery_date();
    await this.enter_details(data);
    await this.submit_order();
    const result = await this.record_created_order(data.test_no);
    this.next_header_order = result.order_number;
    if (close_after) await this.close();
    return result;
  }

  async open(application: string, version: string) {
    if (this.application_open) throw new Error('Sales Order Entry is already open; use the acknowledged next-order header instead of reopening the application.');
    this.reset_order();
    await new FastpathPage(this.page).navigate_to(`${application} ${version}`,
      this.form.frame.getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true }));
    this.application_open = true;
    await this.messages.action_and_continue(() => this.form.click_button('Add (Ctrl+Alt+A)'),
      () => this.form.is_field_visible('HdrBusinessUnit'), 'open sales order header');
    // Wait for a field unique to the new header, not similarly named inquiry filters.
    await this.form.verify_field_visible('HdrBusinessUnit');
  }

  /** Clear per-order state before reusing the open application for another order. */
  private reset_order() {
    this.holds.reset();
    this.order_date = '';
    this.promised_delivery_date = '';
    this.previous_order = '';
  }

  /** Advance from the saved order to a fresh header without resubmitting the previous order. */
  private async prepare_next_header(saved_order: string) {
    let failure: { error: unknown } | undefined;
    await expect.poll(async () => {
      try {
        await this.form.wait_for_idle();
        await this.messages.abort_on_errors('prepare next sales order header');
        const titles = await this.form.frame.locator(jde_locators.report_heading)
          .filter({ visible: true }).allTextContents();
        if (!titles.some(title => /^Order Header Revisions$/i.test(title.replace(/[\s\u200B\uFEFF]+/g, ' ').trim()))) return false;
        const branch = this.form.form_field('HdrBusinessUnit');
        const save = this.form.frame.getByRole('button', { name: 'Save and Continue', exact: true });
        if (!(await branch.isVisible()) || !(await branch.isEnabled()) || !(await save.isVisible()) || !(await save.isEnabled())) return false;
        const previous = this.form.form_field('Previous Order Number');
        return await previous.isVisible() && (await previous.inputValue()).trim() === saved_order;
      } catch (error) {
        if (is_jde_navigation_interruption(error)) return false;
        failure = { error };
        return true;
      }
    }, { timeout: 30_000, message: 'Wait for the saved order to leave a ready Order Header Revisions form; do not resubmit or reopen' }).toBe(true);
    if (failure) throw failure.error;
  }

  /** Fill the configured sales header with field-exit validation. */
  async enter_header(header: SalesOrderTestData['header']) {
    await this.form.fill_field('Long Address Number Sold To', header.sold_to);
    await this.form.fill_field('Long Address Number Ship To', header.ship_to);
    await this.form.fill_field('Customer PO', header.customer_po);
    await this.form.fill_field('HdrBusinessUnit', header.branch_plant);
    // RequestedDate remains a header input; it is distinct from calculated promised delivery.
    await this.form.fill_field('RequestedDate', header.requested_date);
  }

  /** Save once, recognize the visible template destination, and close it before detail entry. */
  async save_header() {
    const is_template_screen = async () => {
      try {
        // JDE's form title can be a plain element rather than an accessible
        // heading. Read only visible titles, normalizing its nonbreaking spaces.
        const titles = await this.form.frame.locator(jde_locators.report_heading)
          .filter({ visible: true }).allTextContents();
        return titles.some(title => /^Work With Available Order Templates$/i.test(title.replace(/[\s\u200B\uFEFF]+/g, ' ').trim()))
          && await this.form.frame.getByRole('button', { name: 'Close (Ctrl+Alt+L)', exact: true }).isVisible();
      } catch (error) {
        if (is_jde_navigation_interruption(error)) return false;
        throw error;
      }
    };
    // Two buttons share this text. The keyboard-shortcut description selects the recorded one.
    const submit = this.form.frame.getByRole('button', {
      name: 'Submit and Enter New', description: 'Ctrl+Shift+N', exact: true,
    });
    // Match the visible destination rather than joining cached/hidden form titles.
    // Once the template screen arrives, finish the header wait and click Close.
    await this.messages.submit_and_continue('Save and Continue', async () =>
      await is_template_screen() || await submit.isVisible(), 'save order header');
    if (await is_template_screen()) {
      console.info('[Sales Order Entry] Template selector opened; closing it before detail entry.');
      // This customer can open a template selector; close it to continue manual entry.
      await this.messages.action_and_continue(() => this.form.click_button('Close (Ctrl+Alt+L)'),
        () => submit.isVisible(), 'close sales order templates');
    }
    await expect(submit).toBeVisible({ timeout: 60_000 });
  }

  async calculate_delivery_date() {
    // Read JDE's actual order date after the header transition. All lines use the
    // same promised delivery date, even if Excel's requested date is different.
    this.order_date = await this.form.read_field('OrderDate');
    this.promised_delivery_date = calculate_promised_delivery_date(this.order_date);
  }

  /** Wait for each lot readiness barrier before entering its sales detail row. */
  async enter_details(data: SalesOrderTestData) {
    if (!this.promised_delivery_date) throw new Error('Calculate the promised delivery date before entering detail lines.');
    for (const [row_index, detail] of data.details.entries()) {
      // Excel LineNo defines ordering; row_index is the zero-based physical grid row.
      await this.messages.abort_on_errors(`before detail line ${detail.line_no}`);
      await this.grid.fill_row(row_index, [
        { column: sales_order_locators.item_number, value: detail.item_number },
        // Item Number controls the valid UoM list in JDE. Validate it first so
        // UoM is never checked while the row still contains a blank item.
        { column: sales_order_locators.quantity_ordered, value: detail.quantity_ordered },
        { column: sales_order_locators.unit_of_measure, value: detail.unit_of_measure },
        // A blank UnitPrice leaves JDE's pricing default intact; zero is an explicit price.
        ...(detail.unit_price === undefined ? [] : [{ column: sales_order_locators.unit_price, value: detail.unit_price }]),
        { column: sales_order_locators.location, value: detail.location },
      ]);
      // Enter all preceding fields while inventory preparation runs in parallel.
      await this.before_lot_entry?.({
        item_number: detail.item_number, branch_plant: data.header.branch_plant, location: detail.location,
        lot_number: detail.lot_number, unit_of_measure: detail.unit_of_measure, quantity_required: detail.quantity_ordered,
      });
      await this.grid.fill_row(row_index, [
        { column: sales_order_locators.lot_number, value: detail.lot_number },
        { column: sales_order_locators.promised_delivery_date, value: this.promised_delivery_date },
      ]);
      await this.form.wait_for_idle();
      await this.messages.abort_on_errors(`after detail line ${detail.line_no}`);
    }
  }

  /** Await full preparation and submit once; require a changed nonblank Previous Order Number. */
  async submit_order() {
    await this.before_order_submit?.();
    // Move focus out of the last cell so its exit validation runs before submission.
    await this.form.act(() => this.form.frame.getByRole('textbox', { name: 'OrderDate', exact: true }).click());
    this.previous_order = await this.form.is_field_visible('Previous Order Number')
      ? await this.form.read_field('Previous Order Number') : '';
    // A changed, non-empty previous-order value proves a new order was accepted.
    // The field merely existing is not enough, because it also exists before save.
    await this.messages.submit_and_continue('Submit and Enter New', async () => {
      if (!(await this.form.is_field_visible('Previous Order Number'))) return false;
      // This is a polling probe: avoid repeating all loading/visibility waits.
      const order_number = (await this.form.form_field('Previous Order Number').inputValue()).trim();
      return order_number !== '' && order_number !== this.previous_order;
    }, 'submit sales order', 'Ctrl+Shift+N');
  }

  /** Verify the captured order number differs from the pre-submission value. */
  async verify_order_created() {
    const order_number = await this.form.read_field('Previous Order Number');
    expect(order_number).not.toBe('');
    expect(order_number).not.toBe(this.previous_order);
  }

  /** Associate the acknowledged order and captured hold codes with the Excel test case. */
  async record_created_order(test_no: string): Promise<SalesOrderResult> {
    await this.verify_order_created();
    this.holds.verify_captured();
    const order_number = await this.form.read_field('Previous Order Number');
    const { order_date: order_date, promised_delivery_date: promised_delivery_date } = this;
    console.info(`[Sales Order Entry] TestNo ${test_no}: created order ${order_number}; OrderDate ${order_date}; Promised Delivery Date ${promised_delivery_date} (14 calendar days).`);
    const hold_codes = this.holds.codes;
    if (hold_codes.length) console.info(`[Sales Order Entry] Order ${order_number}: captured Hold Codes ${hold_codes.join(', ')}.`);
    return { order_number: order_number, order_date: order_date, promised_delivery_date: promised_delivery_date, hold_codes: hold_codes };
  }

  async close() {
    // Cancel the next blank entry opened by "Submit and Enter New", then close the application.
    if (this.next_header_order) await this.prepare_next_header(this.next_header_order);
    const add = this.form.frame.getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true });
    await this.messages.action_and_continue(() => this.form.click_button('Cancel'),
      () => add.isVisible(), 'cancel the next blank sales order');
    await this.form.close_application(add);
    this.application_open = false;
    this.next_header_order = undefined;
  }
}

/** Retain hold codes before warning confirmations replace the order-entry form. */
class SalesOrderHoldTracker {
  private readonly captured_codes = new Set<string>();
  private hold_warning_seen = false;

  constructor(
    private readonly form: JdeForm,
    private readonly on_hold_identified?: (code: string) => Promise<void>,
  ) {}

  get codes(): string[] {
    return [...this.captured_codes];
  }

  reset() {
    this.captured_codes.clear();
    this.hold_warning_seen = false;
  }

  verify_captured() {
    if (this.hold_warning_seen && this.captured_codes.size === 0) {
      throw new Error('JDE reported an order hold, but no Hold Code was captured. Hold release cannot be skipped.');
    }
  }

  async capture(messages: JdeMessages) {
    if (messages.errors > 0) return;
    // Covers "This order is on the following hold(s)" as well as other hold warnings.
    const hold_warning = messages.warnings > 0 && /\b(?:holds?|held)\b/i.test(messages.text);
    this.hold_warning_seen ||= hold_warning;

    const field = this.form.frame.getByRole('textbox', { name: 'Hold Code', exact: true });
    // The field is authoritative even when the warning is absent or worded differently.
    // After Submit and Enter New it can be blank; preserve codes from the saved order.
    // Read visibility and value together: the header can be replaced between
    // isVisible() and inputValue(), leaving inputValue waiting on a vanished field.
    const read_code = () => field.evaluateAll(elements => ({
      ready: document.readyState !== 'loading',
      code: elements.filter(element => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden';
      }).map(element => (element as HTMLInputElement).value.trim()),
    }));
    let snapshot: Awaited<ReturnType<typeof read_code>> | undefined;
    let read_failure: { error: unknown } | undefined;
    const capture = async () => {
      try {
        snapshot = await read_code();
        return snapshot.ready;
      } catch (error) {
        if (is_jde_navigation_interruption(error)) return false;
        read_failure = { error };
        return true;
      }
    };
    if (!(await capture())) {
      await expect.poll(capture, { timeout: 15_000, message: 'Read Hold Code after sales-form navigation' }).toBe(true);
    }
    if (read_failure) throw read_failure.error;
    if (!snapshot?.ready) throw new Error('Sales Hold Code snapshot remained unreadable.');
    if (snapshot.code.length > 1) throw new Error('Multiple visible Hold Code fields; cannot identify the order hold.');
    const code = snapshot.code[0] || '';
    if (!code) {
      if (hold_warning && this.captured_codes.size === 0) {
        throw new Error('JDE reports that the order is on hold, but Hold Code is blank or unavailable. Hold release cannot be skipped.');
      }
      return;
    }
    if (this.captured_codes.has(code)) return;
    // Queue the secondary lookup; the main session continues entering/submitting the order.
    await this.on_hold_identified?.(code);
    this.captured_codes.add(code);
    console.info(`[Sales Order Entry] Captured Hold Code ${code} for the later hold release process.`);
  }
}
