// File role: Implements JDE page interactions for the OTC48 process in 03_hold_process.ts.

import { expect, type BrowserContext, type Page } from '@playwright/test';
import { otc48_config, type SalesOrderTestData } from '../../../config/otc/48.config';
import { JdeForm } from '../../../common/form';
import { JdeGrid } from '../../../common/grid';
import { hold_release_locators, jde_locators } from '../../../common/locators';
import { JdeSession, ThirdSession } from '../../../common/session';
import { FastpathPage } from '../../../utils/fastpath';
import { JdeMessageProcessor, is_jde_navigation_interruption } from '../../../utils/jde_messages';
import { LoadingPage } from '../../../utils/loading';
import { LotPreparation, lot_requirements, lot_requirement_key, type LotRequirement, type LotPreparationResult } from '../../../utils/lot_preparation';
import { LotAvailabilityCheck } from '../../../utils/lot_availability';
import { InventoryAdjustment } from '../../../utils/inventory_adjustment';
import { LotHoldRemoval } from '../../../utils/lot_hold_removal';
import type { SalesOrderResult } from './02_sales_order_entry';

/** P42090 reads hold passwords in the secondary session for the release handoff. */
export class HoldPasswordPage {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  private application_open = false;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  async prepare() {
    await new FastpathPage(this.page).navigate_to(otc48_config.hold_process.password_lookup.application,
      this.form.frame.getByRole('textbox', { name: 'Hold Code', exact: true })
        .and(this.form.frame.locator('input:not([name^="qbe"])')));
    await this.verify_ready();
    this.application_open = true;
  }

  async verify_ready() {
    await this.form.verify_field_visible('Hold Code');
    await this.form.verify_field_visible('Branch/Plant');
    await this.form.wait_for_idle();
  }

  private async step<T>(name: string, action: () => Promise<T>): Promise<T> {
    const started = Date.now();
    console.info(`[Secondary Session] ${name}: starting.`);
    try {
      const result = await action();
      console.info(`[Secondary Session] ${name}: completed in ${Date.now() - started}ms.`);
      return result;
    } catch (error) {
      console.error(`[Secondary Session] ${name}: failed after ${Date.now() - started}ms.`);
      throw error;
    }
  }

  async find_password(hold_code: string, branch_plant: string): Promise<string> {
    if (!hold_code.trim() || !branch_plant.trim()) throw new Error('Hold Code and Branch/Plant are required for password lookup.');
    if (!this.application_open) await this.prepare();
    console.info(`[Secondary Session] Filtering hold ${hold_code}, branch ${branch_plant}.`);
    await this.step('Fill and validate hold filters', async () => {
      await this.form.fill_field('Hold Code', hold_code);
      await this.form.fill_field('Branch/Plant', branch_plant);
      await this.form.verify_field_value('Hold Code', hold_code);
      await this.form.verify_field_value('Branch/Plant', branch_plant);
    });
    await this.step('Find hold records', async () => {
      await this.messages.check_action(() => this.form.submit_button('Find (Ctrl+Alt+I)'), 'find hold password');
    });

    // Checkbox names can be empty until the row is focused. Match the populated
    // record's own cells instead of requiring an accessible name such as "Row:".
    const row = this.form.rows_matching_cells([hold_code, branch_plant]);
    await this.step(`Wait for record ${hold_code} / ${branch_plant}`, async () => {
      try {
        await expect(row, `Wait for one hold record for ${hold_code}, branch ${branch_plant}`)
          .toHaveCount(1, { timeout: 60_000 });
      } catch (error) {
        // Diagnose the inquiry controls only; never print the password field or its value.
        const controls = await this.form.frame.getByRole('checkbox').evaluateAll(elements => elements.map(element => ({
          id: element.id,
          name: element.getAttribute('name'),
          aria_label: element.getAttribute('aria-label'),
          title: element.getAttribute('title'),
        }))).catch(() => []);
        const matches = await row.count().catch(() => -1);
        console.error(`[Secondary Session] Record lookup diagnostics: ${JSON.stringify({ matching_rows: matches, checkboxes: controls })}`);
        throw error;
      }
    });
    await this.step('Activate and check the matching hold row', () => this.form.select_row(row, hold_code));
    console.info(`[Secondary Session] Hold record selected for ${hold_code}; opening password.`);
    await this.step('Open the selected hold', async () => {
      await this.messages.submit_and_continue('Select (Ctrl+Alt+S)',
        () => this.form.is_field_visible('Password'), 'open hold password');
    });
    const password = await this.step('Read the password field', () => this.form.read_field('Password'));
    if (!password || /^[*•●]+$/.test(password)) {
      throw new Error(`The password for hold ${hold_code} in branch ${branch_plant} is blank or masked.`);
    }
    await this.step('Return to the hold inquiry', async () => {
      await this.form.click_button('Cancel (Ctrl+Alt+L)');
      await this.form.verify_field_visible('Hold Code');
    });
    console.info(`[Hold Password] Password retrieved for hold ${hold_code} in branch ${branch_plant}.`);
    return password;
  }

  async close() {
    if (!this.application_open) return;
    await this.step('Close hold_password application', () => this.form.close_application(
      this.form.frame.getByRole('textbox', { name: 'Hold Code', exact: true })
        .and(this.form.frame.locator('input:not([name^="qbe"])'))));
    this.application_open = false;
  }
}

/** P43070 releases the created order in its assigned browser session. */
export class HoldReleasePage {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  private application_open = false;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  private held_row(order_number: string, hold_code: string) {
    return this.form.rows_matching_cells([order_number, hold_code]);
  }

  private order_filter() {
    return this.form.frame.getByRole('textbox', { name: 'Order Number', exact: true })
      .and(this.form.frame.locator(hold_release_locators.order_number_filter));
  }

  private async find_order(order_number: string) {
    const filter = this.order_filter();
    await new LoadingPage(this.page).wait_for_ready(filter, 'Wait for the held-order inquiry filter', this.form.frame);
    await this.form.act(() => filter.fill(order_number));
    // Record Reserved is an inquiry warning. Its OK control need not send a
    // request, so refresh Find only; never replay a release submission here.
    for (let refresh = 0; ; refresh++) {
      await expect(filter, 'Keep the requested held-order filter during reservation recovery').toHaveValue(order_number);
      if (refresh === 0) await this.form.submit_action(() => filter.press('Enter'), 'find held order');
      else await this.form.submit_button('Find (Ctrl+Alt+I)');
      const messages = await this.messages.read();
      if (messages.errors > 0) await this.messages.abort_on_errors('find held order');
      if (messages.warnings === 0) break;
      const issue = messages.text.split('Issues (click each label for more information):')[1]
        ?.split('Please look for the highlighted fields')[0].replace(/\s+/g, ' ').trim();
      if (messages.warnings !== 1 || issue !== 'Record Reserved'
        || !/^Work With Held Orders$/i.test(await this.form.read_form_title())) {
        throw new Error(`Held-order Find reported an unexpected warning; stopped without confirming it.\n${messages.text}`);
      }
      if (refresh >= 2) throw new Error(`Held-order Find stayed reserved for order ${order_number} after two read-only refreshes. Review JDE before continuing.`);
      console.info(`[Hold Release] Order ${order_number}: Record Reserved on Find; refreshing inquiry ${refresh + 1}/2 without pressing OK.`);
    }
    await new JdeGrid(this.form.frame, hold_release_locators.grid_id)
      .scroll_to_column(hold_release_locators.hold_code_column);
  }

  private async release_destination(order_number: string, hold_code: string) {
    // Capture both destinations together: JDE may replace inquiry between any
    // two awaited reads. Never wait on an inquiry field after it has disappeared.
    try {
      return await this.form.form_field('Password').or(this.order_filter())
        .or(this.held_row(order_number, hold_code))
        .or(this.form.frame.locator(jde_locators.report_heading))
        .evaluateAll((elements, order) => {
          if (document.readyState === 'loading') return false;
          const visible = (element: Element) => element.getClientRects().length > 0
            && getComputedStyle(element).visibility !== 'hidden';
          const live = elements.filter(visible);
          const fields = live.filter(element => element.tagName === 'INPUT') as HTMLInputElement[];
          if (fields.some(field => !field.name.startsWith('qbe'))) return true;
          const inquiry = live.some(element => element.matches('#formHeading, #jdeFormTitle')
            && /^Work With Held Orders$/i.test((element.textContent || '').replace(/\s+/g, ' ').trim()));
          // A reused P43070 session can release directly without another password
          // dialog. The caller still refreshes Find and verifies absence afterwards.
          return inquiry && fields.some(field => field.name.startsWith('qbe') && field.value.trim() === order)
            && !live.some(element => element.tagName === 'TR');
        }, order_number);
    } catch (error) {
      if (is_jde_navigation_interruption(error)) return false; // Shared bounded poll retries only this read.
      throw error;
    }
  }

  private async is_reservation_rejection(error: unknown) {
    // Only a reported JDE rejection is recoverable, never HTTP/transport errors
    // or a missing response whose business outcome is unknown.
    if (!(error instanceof Error) || !/^\[JDE\].*: 1 error\(s\); aborting\./.test(error.message)) return false;
    const messages = await this.messages.read();
    const issue = messages.text.split('Issues (click each label for more information):')[1]
      ?.split('Please look for the highlighted fields')[0].replace(/\s+/g, ' ').trim();
    return messages.errors === 1 && messages.warnings === 0 && !!issue
      && /^Reserved by .+$/.test(issue)
      && /^Work With Held Orders$/i.test(await this.form.read_form_title());
  }

  async release(order_number: string, hold_code: string, password: string, close_after = true) {
    if (!order_number.trim() || !hold_code.trim() || !password) {
      throw new Error('Order number, hold code and its retrieved password are required for release.');
    }
    const { application, version } = otc48_config.hold_process.order_release;
    if (!this.application_open) {
      await new FastpathPage(this.page).navigate_to(`${application} ${version}`, this.order_filter());
      this.application_open = true;
    }
    await this.find_order(order_number);
    let reservation_refreshes = 0;
    for (;;) {
      const row = this.held_row(order_number, hold_code);
      await expect(row, `Wait for one held row for order ${order_number}, hold ${hold_code}`)
        .toHaveCount(1, { timeout: 60_000 });
      await this.form.select_row(row, hold_code);
      await this.form.act(() => this.form.frame.locator('a').filter({ hasText: /^Row$/ }).click());
      try {
        await this.messages.action_and_continue(
          () => this.form.submit_action(() => this.form.frame.getByText('Release', { exact: true }).click(), 'open hold release'),
          () => this.release_destination(order_number, hold_code), 'open hold release');
        break;
      } catch (error) {
        if (!await this.is_reservation_rejection(error)) throw error;
        let rejection = error;
        for (;;) {
          if (reservation_refreshes >= 2) throw rejection;
          await expect(this.order_filter(), 'Preserve the reserved order filter before Find').toHaveValue(order_number);
          console.info(`[Hold Release] Order ${order_number}: reservation; Find refresh ${++reservation_refreshes}/2.`);
          try {
            // Deliberately bypass only the pre-action issue check: this read-only
            // Find must be allowed to clear the already-identified reservation.
            await this.form.submit_button('Find (Ctrl+Alt+I)');
            await this.messages.abort_on_errors('refresh reserved held order');
            break;
          } catch (refresh_error) {
            if (!await this.is_reservation_rejection(refresh_error)) throw refresh_error;
            rejection = refresh_error;
          }
        }
      }
    }
    if (await this.form.is_field_visible('Password')) {
      await this.form.fill_field('Password', password);
      await this.messages.submit_and_continue('OK (Ctrl+Alt+O)', async () =>
        !(await this.form.is_field_visible('Password')), 'release order hold');
    }

    // A closed password dialog alone is insufficient: refresh the held-order inquiry.
    await this.find_order(order_number);
    await expect(this.held_row(order_number, hold_code), 'Released hold must no longer appear in the held-order inquiry')
      .toHaveCount(0);
    console.info(`[Hold Release] Released hold ${hold_code} on order ${order_number}.`);
    if (close_after) await this.close();
  }

  async close() {
    if (!this.application_open) return;
    await this.form.close_application(this.order_filter());
    this.application_open = false;
    console.info('[Hold Release] Hold-release application closed using Close.');
  }
}

/** Prepare inventory in session two, then share lot holds across sessions two and three. */
export class HoldProcess {
  private prepared_lots: LotPreparationResult[] = [];
  private preparation?: Promise<{ error?: unknown }>;
  private third_preparation?: Promise<{ error?: unknown }>;
  private password_preparation?: Promise<{ error?: unknown }>;
  private secondary_context?: BrowserContext;
  private third_session?: ThirdSession;
  private release_session?: ThirdSession;
  private release_startup?: Promise<void>;
  private release_page?: HoldReleasePage;
  private password_page?: HoldPasswordPage;
  private readonly passwords = new Map<string, string>();
  private readonly released = new Set<string>();
  private readonly pending_passwords = new Map<string, Promise<{ ok: true } | { ok: false; error: unknown }>>();
  private password_queue: Promise<void> = Promise.resolve();
  private closing = false;
  private readonly lot_readiness = new Map<string, { promise: Promise<void>; resolve: () => void; ready: boolean }>();

  constructor(private readonly main_page: Page) {}

  /** Begin one inventory preparation pass; background mode releases detail entry per ready lot. */
  async start(data: SalesOrderTestData | readonly SalesOrderTestData[], background = false) {
    if (this.secondary_context) throw new Error('The secondary hold session is already started.');
    const requirements = lot_requirements(data); // Validate before logging in or changing inventory.
    this.lot_readiness.clear();
    for (const requirement of requirements) {
      let resolve!: () => void;
      const promise = new Promise<void>(done => { resolve = done; });
      this.lot_readiness.set(lot_requirement_key(requirement), { promise, resolve, ready: false });
    }
    this.prepared_lots = [];
    const browser = this.main_page.context().browser();
    if (!browser) throw new Error('A browser is required to create the secondary JDE session.');
    // JDE can reject overlapping sign-ins that reuse the same account. Finish
    // the primary authentication before starting the secondary session login.
    await new JdeSession(this.main_page).login();
    console.info('[Main Session] Logged in and ready for Sales Order Entry.');
    this.secondary_context = await browser.newContext();
    // Manually created contexts do not inherit the test fixture's action deadline.
    this.secondary_context.setDefaultTimeout(30_000);
    this.secondary_context.setDefaultNavigationTimeout(60_000);
    this.closing = false;
    try {
      const secondary_page = await this.secondary_context.newPage();
      this.password_page = new HoldPasswordPage(secondary_page);
      this.third_session = new ThirdSession();
      // Session three is temporary: start it only once the inquiry finds three new lots.
      // Main order header entry can run while the secondary session prepares stock.
      // Retain failures as results so a background rejection cannot be lost.
      const inventory_preparation = (async () => {
        await new JdeSession(secondary_page).login('secondary');
        if (this.closing) throw new Error('Workflow sessions closed during login.');
        const availability = new LotAvailabilityCheck(secondary_page);
        const adjustment = new InventoryAdjustment(secondary_page);
        let hold_removal: LotHoldRemoval | undefined;
        const secondary_hold_removal = new LotHoldRemoval(secondary_page, 'Secondary Session');
        const new_lots = new Set<string>();
        try {
          this.prepared_lots = await new LotPreparation({
            read_on_hand: requirements => availability.read_many(requirements, (requirement, result) => {
              if (result.lot_exists || this.closing) return;
              new_lots.add(JSON.stringify([requirement.item_number.trim(), requirement.branch_plant.trim(), requirement.lot_number.trim()]));
              if (new_lots.size > 2 && !this.third_preparation) {
                console.info('[Lot Preparation] Three new lots found; starting temporary session three.');
                this.third_preparation = this.get_third_session().start(browser).then(() => ({}), error => ({ error }));
              }
            }),
            add_quantities: async additions => {
              await availability.close();
              await adjustment.add_many(additions);
            },
            remove_lot_holds: async (requirements, on_removed) => {
              if (this.closing) throw new Error('Workflow sessions closed before lot hold removal.');
              const third_ready = await this.third_preparation;
              if (third_ready?.error !== undefined) throw third_ready.error;
              if (this.closing) throw new Error('Workflow sessions closed during third-session preparation.');
              if (this.third_preparation) hold_removal ??= new LotHoldRemoval(this.get_third_session().get_page());
              // This callback runs only after all secondary inventory work has
              // finished. Password tasks remain gated on preparation, so session
              // two is free to take a disjoint share of a multi-lot batch.
              const unique = [...new Map(requirements.map(requirement => [
                JSON.stringify([requirement.item_number.trim(), requirement.branch_plant.trim(), requirement.lot_number.trim()]), requirement,
              ])).values()];
              const third_lots = this.third_preparation ? unique.filter((_, index) => index % 2 === 0) : [];
              const secondary_lots = this.third_preparation ? unique.filter((_, index) => index % 2 === 1) : unique;
              if (secondary_lots.length) await availability.close();
              console.info(`[Lot Holds] Session three: ${third_lots.length} lot(s); idle session two: ${secondary_lots.length} lot(s).`);
              const batches = await Promise.allSettled([
                ...(third_lots.length ? [(async () => {
                  try { await hold_removal!.remove_many(third_lots, on_removed); }
                  finally { await this.get_third_session().close(); }
                })()] : []),
                ...(secondary_lots.length ? [secondary_hold_removal.remove_many(secondary_lots, on_removed)] : []),
              ]);
              // Wait for both browser sessions even when one fails. Never start a
              // password lookup while the other session still has a hold save active.
              const failed = batches.find(batch => batch.status === 'rejected');
              if (failed?.status === 'rejected') throw failed.reason;
            },
          }, result => {
            const readiness = this.lot_readiness.get(lot_requirement_key(result));
            if (readiness && !readiness.ready) {
              readiness.ready = true;
              readiness.resolve();
              console.info(`[Lot Preparation] Item ${result.item_number}, lot ${result.lot_number}, location ${result.location} is ready for detail entry.`);
            }
          }).prepare(data);
          await availability.close();
          console.info('[Secondary Session] Lot stock is ready for all Excel items.');
        } finally {
          // Also release a session still logging in if inquiry, creation or a save fails.
          if (this.third_preparation) await this.get_third_session().close();
        }
      })().then(() => ({}), error => ({ error }));
      this.preparation = inventory_preparation;
      this.password_preparation = (async () => {
        await this.wait_for_preparation();
        if (this.closing) throw new Error('Workflow sessions closed before password lookup.');
        await this.password_page!.prepare();
        console.info('[Secondary Session] Hold password lookup is ready.');
      })().then(() => ({}), error => ({ error }));
      // Inventory preparation now runs in the background after primary login.
      if (!background) await this.wait_for_preparation();
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  /** Await every started inventory and hold batch before order submission or password lookup. */
  async wait_for_preparation() {
    if (!this.preparation) throw new Error('Start workflow sessions before waiting for lot preparation.');
    const result = await this.preparation;
    if (result.error !== undefined) throw result.error;
    const third = await this.third_preparation;
    if (third?.error !== undefined) throw third.error;
  }

  /** Release one aggregated lot requirement when stock and hold saves are acknowledged; propagate failure. */
  async wait_for_lot(requirement: LotRequirement) {
    const preparation = this.preparation;
    const readiness = this.lot_readiness.get(lot_requirement_key(requirement));
    if (!preparation || !readiness || this.closing) throw new Error(`Lot ${requirement.lot_number} is not part of active inventory preparation.`);
    // A failed batch must release waiters for lots whose save never succeeded.
    await Promise.race([readiness.promise, preparation.then(result => {
      if (result.error !== undefined) throw result.error;
      if (!readiness.ready) throw new Error(`Lot ${requirement.lot_number} preparation completed without a readiness acknowledgement.`);
    })]);
  }

  /** Expose preparation results derived from initial stock and saved additions, not a fresh inquiry. */
  get_lot_preparation_results(): readonly LotPreparationResult[] {
    return this.prepared_lots.map(result => ({ ...result }));
  }

  get_third_session(): ThirdSession {
    if (!this.third_session) throw new Error('Start all workflow sessions before using the third session.');
    return this.third_session;
  }

  async verify_ready() {
    await this.wait_for_preparation();
    if (!this.secondary_context || !this.password_page || this.secondary_context === this.main_page.context()) {
      throw new Error('Separate main and secondary JDE sessions must be started first.');
    }
    await new LoadingPage(this.main_page).verify_dashboard_loaded();
    const password_ready = await this.password_preparation;
    if (password_ready && 'error' in password_ready) throw password_ready.error;
    await this.password_page.verify_ready();
    this.get_third_session().verify_closed();
  }

  /** Deduplicate password work and defer use of the secondary page until inventory is idle. */
  queue_password_lookup(hold_code: string, branch_plant: string): void {
    if (!this.password_page || this.closing) throw new Error('Start the secondary hold session before looking up a password.');
    if (!hold_code.trim() || !branch_plant.trim()) throw new Error('Hold Code and Branch/Plant are required for password lookup.');
    const key = JSON.stringify([branch_plant, hold_code]);
    if (this.passwords.has(key) || this.pending_passwords.has(key)) return;
    const password_page = this.password_page;
    console.info(`[Secondary Session] Queued password lookup for hold ${hold_code}, branch ${branch_plant}; main session can continue.`);
    // One secondary page processes its lookups in order. Results retain failures
    // without unhandled promise rejections while the main session is still working.
    const task = this.password_queue.then(async (): Promise<{ ok: true } | { ok: false; error: unknown }> => {
      try {
        if (this.closing) throw new Error('The secondary session closed before password lookup completed.');
        const ready = await this.password_preparation;
        if (ready && 'error' in ready) throw ready.error;
        if (this.closing) throw new Error('The secondary session closed during preparation.');
        this.passwords.set(key, await password_page.find_password(hold_code, branch_plant));
        return { ok: true };
      } catch (error) {
        console.error(`[Secondary Session] Password lookup failed for hold ${hold_code}, branch ${branch_plant}.`);
        return { ok: false, error };
      }
    });
    this.pending_passwords.set(key, task);
    this.password_queue = task.then(() => {});
  }

  async lookup_password(hold_code: string, branch_plant: string) {
    this.queue_password_lookup(hold_code, branch_plant);
    const result = await this.pending_passwords.get(JSON.stringify([branch_plant, hold_code]));
    if (result && !result.ok) throw result.error;
  }

  /** Wait for all queued password inquiries and propagate their failures. */
  async wait_for_passwords() {
    await this.wait_for_preparation();
    const ready = await this.password_preparation;
    if (ready && 'error' in ready) throw ready.error;
    const results = await Promise.all(this.pending_passwords.values());
    for (const result of results) if (!result.ok) throw result.error;
    // All queued lookups are finished. Retain the passwords and browser session,
    // but leave the hold application through its own Close button.
    await this.password_page?.close();
  }

  /** Hand off the existing idle session after all inventory/password work finishes. */
  async secondary_page_for_reports(): Promise<Page> {
    await this.wait_for_passwords();
    const page = this.secondary_context?.pages()[0];
    if (!page || page.isClosed()) throw new Error('The secondary JDE session is unavailable for report lookup.');
    return page;
  }

  verify_password_available(hold_code: string, branch_plant: string) {
    if (!this.passwords.has(JSON.stringify([branch_plant, hold_code]))) {
      throw new Error(`No password was retrieved for hold ${hold_code} in branch ${branch_plant}.`);
    }
  }

  async release(order: Pick<SalesOrderResult, 'order_number' | 'hold_codes'>, branch_plant: string) {
    if (order.hold_codes.length) console.info('[Main Session] Waiting for secondary-session passwords before hold release.');
    await this.wait_for_passwords();
    for (const hold_code of new Set(order.hold_codes)) {
      const key = JSON.stringify([branch_plant, hold_code]);
      const password = this.passwords.get(key);
      if (password === undefined) throw new Error(`No password was retrieved for hold ${hold_code} in branch ${branch_plant}.`);
      await new HoldReleasePage(this.main_page).release(order.order_number, hold_code, password);
      this.released.add(JSON.stringify([order.order_number, hold_code]));
    }
    if (!order.hold_codes.length) console.info(`[Hold Release] Order ${order.order_number}: no populated Hold Code was found during order entry; release skipped.`);
  }

  /** Release a completed order while the main session enters the next one. */
  async release_in_third_session(order: Pick<SalesOrderResult, 'order_number' | 'hold_codes'>, branch_plant: string) {
    const codes = [...new Set(order.hold_codes)];
    if (!codes.length) {
      console.info(`[Hold Release] Order ${order.order_number}: no populated Hold Code; release skipped.`);
      return;
    }
    // Lot preparation owns the temporary third session until its work and cleanup
    // finish. Start a separate release session only afterwards.
    await this.wait_for_preparation();
    for (const code of codes) await this.lookup_password(code, branch_plant);
    if (this.closing) throw new Error('Workflow sessions closed before order hold release.');
    if (!this.release_startup) {
      const browser = this.main_page.context().browser();
      if (!browser) throw new Error('A browser is required for the order hold release session.');
      this.release_session = new ThirdSession();
      this.release_startup = this.release_session.start(browser);
    }
    await this.release_startup;
    this.release_page ??= new HoldReleasePage(this.release_session!.get_page());
    for (const code of codes) {
      const password = this.passwords.get(JSON.stringify([branch_plant, code]));
      if (password === undefined) throw new Error(`No password was retrieved for hold ${code} in branch ${branch_plant}.`);
      await this.release_page.release(order.order_number, code, password, false);
      this.released.add(JSON.stringify([order.order_number, code]));
    }
  }

  /** Close the owned release session after awaiting its work. */
  async close_release_session() {
    await this.release_page?.close();
    await this.release_session?.close();
    this.release_page = undefined;
    this.release_session = undefined;
    this.release_startup = undefined;
  }

  verify_released(order: Pick<SalesOrderResult, 'order_number' | 'hold_codes'>) {
    for (const code of order.hold_codes) {
      if (!this.released.has(JSON.stringify([order.order_number, code]))) {
        throw new Error(`Hold ${code} on order ${order.order_number} has not been verified as released.`);
      }
    }
  }

  async close() {
    this.closing = true;
    try {
      const closed = await Promise.allSettled([
        this.secondary_context?.close(),
        this.third_session?.close(),
        this.release_session?.close(),
      ]);
      const failure = closed.find(result => result.status === 'rejected');
      if (failure?.status === 'rejected') throw failure.reason;
    } finally {
      // Context closure cancels active locator waits; queued tasks settle safely.
      await this.preparation;
      await this.third_preparation;
      await this.password_preparation;
      await this.password_queue;
      await this.release_startup?.catch(() => {});
      this.preparation = undefined;
      this.third_preparation = undefined;
      this.password_preparation = undefined;
      this.secondary_context = undefined;
      this.third_session = undefined;
      this.release_session = undefined;
      this.release_page = undefined;
      this.release_startup = undefined;
      this.password_page = undefined;
      this.passwords.clear();
      this.released.clear();
      this.pending_passwords.clear();
      this.lot_readiness.clear();
      this.password_queue = Promise.resolve();
    }
  }
}
