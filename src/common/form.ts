// File role: Provides shared Playwright and JDE foundation behavior in form.ts.

/** Reusable JDE application, popup and batch-report forms for all workflows. */
import { expect, type Locator, type Page, type Request } from '@playwright/test';
import { jde_locators } from './locators';
import { LoadingPage } from '../utils/loading';
import { FastpathPage } from '../utils/fastpath';
import { JdeMessageProcessor, is_jde_navigation_interruption, type JdeErrorAllowance } from '../utils/jde_messages';

/** Common controls inside JDE's application iframe. Keep screen-specific sequences in pages. */
// Shared: Yes — pages use this form wrapper for safe field and action handling.
export class JdeForm {
  readonly frame;
  private readonly loading: LoadingPage;

  constructor(private readonly page: Page, readonly error_allowance?: JdeErrorAllowance) {
    // A FrameLocator resolves the current iframe again after JDE replaces a form.
    this.frame = page.frameLocator(jde_locators.application_frame);
    this.loading = new LoadingPage(page);
  }

  /** Wait for both shell and application progress indicators; never click an overlay. */
  async wait_for_idle() {
    await this.loading.wait_for_idle(this.frame);
  }

  /** Run a control action between idle checks and stop on reported JDE errors. */
  async act(action: () => Promise<unknown>) {
    await this.wait_for_idle();
    await action();
    await this.wait_for_idle();
    await new JdeMessageProcessor(this).abort_on_errors('complete JDE control action');
  }

  /** Click an exact button name through the shared loading and error checks. */
  async click_button(name: string) {
    await this.act(() => this.frame.getByRole('button', { name, exact: true }).click());
  }

  /** Exit through JDE's Close control and wait until this application's controls disappear. */
  async close_application(application_control: Locator) {
    await this.click_button('Close (Ctrl+Alt+L)');
    await expect(application_control, 'Wait for the closed JDE application to disappear')
      .toBeHidden({ timeout: 60_000 });
  }

  /** Submit a server-backed action. The message processor checks the resulting UI separately. */
  async submit_button(name: string, description?: string) {
    await this.submit_action(() => this.frame.getByRole('button', { name, description, exact: true }).click(), name);
  }

  /** Submit a link action with response acknowledgement before checking its destination. */
  async submit_link(name: string) {
    await this.submit_action(() => this.frame.getByRole('link', { name, exact: true }).click(), name);
  }

  /** Cancel once and wait for the caller-supplied destination control. */
  async cancel_form(destination: Locator, description: string) {
    await this.click_button('Cancel (Ctrl+Alt+L)');
    await this.loading.wait_for_ready(destination, description, this.frame);
  }

  /** Shared response/loading checks for buttons and Enter in inquiry filters. */
  async submit_action(action: () => Promise<unknown>, description = 'JDE action') {
    await this.wait_for_idle();
    // Arm the response listener before clicking so a fast response cannot be missed.
    // E1VirtualClient is the action endpoint observed in the recorded environment.
    let requests = 0;
    let request_failure = '';
    const matches = (request: Request) => request.method() === 'POST' && request.url().includes('/jde/E1VirtualClient.mafService');
    const observed = (request: Request) => { if (matches(request)) requests++; };
    const failed = (request: Request) => { if (matches(request)) request_failure = request.failure()?.errorText || 'Request failed'; };
    this.page.on('request', observed);
    this.page.on('requestfailed', failed);
    let response;
    try {
      [response] = await Promise.all([
        this.page.waitForResponse(response => matches(response.request()), { timeout: 30_000 }).catch(error => {
          if (!(error instanceof Error) || error.name !== 'TimeoutError') throw error;
          throw new Error(`[JDE] ${description}: no submission response within 30 seconds; ${requests} matching POST request(s) observed on this page.${request_failure ? ` Network failure: ${request_failure}.` : ''} The submission outcome is unknown; stopped without repeating the action. Check JDE server/network availability and the record before resubmitting.`, { cause: error });
        }),
        action(),
      ]);
    } finally {
      this.page.off('request', observed);
      this.page.off('requestfailed', failed);
    }
    if (!response.ok()) throw new Error(`JDE action returned HTTP ${response.status()}.`);
    const failure = await response.finished();
    if (failure) throw failure;
    await this.wait_for_idle();
    await new JdeMessageProcessor(this).abort_on_errors('complete JDE submission');
  }

  /** Fill a header field and trigger JDE field-exit validation. */
  async fill_field(name: string, value: string) {
    await this.fill_control(this.form_field(name), value);
  }

  /** Fill and Tab out of a control, allowing dependent fields to update before returning. */
  async fill_control(field: Locator, value: string) {
    await this.wait_for_idle();
    await field.fill(value, { timeout: 30_000 });
    // JDE runs field-exit validation and dependent-field updates when focus leaves.
    await field.press('Tab', { timeout: 30_000 });
    await this.wait_for_idle();
    await new JdeMessageProcessor(this).abort_on_errors('validate JDE field');
  }

  /** Wait for a destination-specific field while checking loading and errors. */
  async verify_field_visible(name: string) {
    // Use a field unique to the destination form to wait for an actual screen transition.
    await this.loading.wait_for_ready(this.form_field(name), `Wait for field ${name}`, this.frame);
  }

  /** Wait for the header field and return its value without JDE padding. */
  async read_field(name: string) {
    await this.verify_field_visible(name);
    // JDE pads fields such as business units; callers should receive the usable value.
    return (await this.form_field(name).inputValue()).trim();
  }

  /** Assert the live field value, allowing surrounding JDE padding. */
  async verify_field_value(name: string, value: string) {
    const escaped = value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await expect(this.form_field(name)).toHaveValue(new RegExp(`^\\s*${escaped}\\s*$`));
  }

  /** Probe field visibility without waiting; suitable for destination polling. */
  async is_field_visible(name: string) {
    // This is a snapshot probe for polling callbacks, rather than a wait/assertion.
    return this.form_field(name).isVisible();
  }

  /** Read normalized form titles; a navigation interruption leaves this poll unreadable. */
  async read_form_title() {
    // Snapshot reads must return an empty title during a transition, not wait on a missing node.
    const titles = await this.frame.locator(jde_locators.form_heading).allTextContents().catch(error => {
      if (/Execution context was destroyed|Frame was detached|frame was detached/.test(String(error))) return [];
      throw error;
    });
    return titles.join(' ').replace(/\s+/g, ' ').trim();
  }

  /** Match a record's own cells, excluding JDE's enclosing layout-table rows. */
  rows_matching_cells(values: string[]) {
    let rows = this.frame.getByRole('row');
    for (const value of values) {
      const escaped = value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      rows = rows.filter({ has: this.frame.locator(':scope > td')
        .filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`) }) });
    }
    return rows;
  }

  /** Select an inquiry record and require its checkbox to survive a delayed grid refresh.
   * Only the idempotent row selection may be restored; no business submission is replayed.
   */
  async select_row(row: Locator, cell_value: string) {
    await expect(row, `Wait for one record containing ${cell_value}`).toHaveCount(1, { timeout: 60_000 });
    const escaped = cell_value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cell = row.locator(':scope > td').filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`) });
    await expect(cell, `Find the record cell ${cell_value}`).toHaveCount(1);
    await this.act(() => cell.click({ timeout: 15_000 }));
    // P43070 exposes an unnamed checkbox; scoping to the data row also excludes Select All.
    const checkbox = row.getByRole('checkbox');
    await expect(checkbox, 'Find one checkbox in the selected record').toHaveCount(1);
    await expect(checkbox).toBeEnabled({ timeout: 15_000 });
    let selection_attempts = 0;
    let checked_since = 0;
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      await this.wait_for_idle();
      await new JdeMessageProcessor(this).abort_on_errors('select inquiry record');
      await expect(row).toHaveCount(1);
      if (await checkbox.isChecked()) {
        checked_since ||= Date.now();
        if (Date.now() - checked_since >= 500) return;
      } else {
        checked_since = 0;
        if (++selection_attempts > 3) throw new Error(`Inquiry record ${cell_value} did not retain its selection after three attempts; no submission was made.`);
        await this.act(() => checkbox.check({ timeout: 15_000 }));
      }
      await this.page.waitForTimeout(100);
    }
    throw new Error(`Inquiry record ${cell_value} selection did not settle; no submission was made.`);
  }

  /** Locate an exact header textbox while excluding same-named QBE filters. */
  form_field(name: string) {
    // JDE query-by-example inputs can share the header field's accessible name.
    // Excluding qbe inputs preserves strict matching without choosing an arbitrary first match.
    return this.frame.getByRole('textbox', { name, exact: true })
      .and(this.frame.locator(jde_locators.form_text_field));
  }
}

/** Page-level equivalent of JdeForm for Data Browser's separate windows. */
// Shared: Yes — reuse this wrapper for JDE popup forms instead of adding popup helpers in pages.
export class JdePopupForm {
  readonly error_allowance = undefined;
  readonly frame: Page;
  readonly messages: JdeMessageProcessor;
  private readonly loading: LoadingPage;

  constructor(page: Page) {
    this.frame = page;
    this.loading = new LoadingPage(page);
    this.messages = new JdeMessageProcessor(this);
  }

  /** Wait for current loading indicators; each action needs a fresh check. */
  async wait_for_idle() { await this.loading.wait_for_idle(); }

  /** Run a control action between idle checks and stop on reported JDE errors. */
  async act(action: () => Promise<unknown>) {
    await this.wait_for_idle();
    await action();
    await this.wait_for_idle();
    await this.messages.abort_on_errors('Data Browser action');
  }

  async submit_button(name: string, description?: string) {
    await this.act(() => this.frame.getByRole('button', { name, description, exact: true }).click());
  }

  /** Run a read-only popup query and require its HTTP response and error checks. */
  async query(name: string) {
    await this.wait_for_idle();
    const [response] = await Promise.all([
      this.frame.waitForResponse(response => response.request().method() === 'POST'
        && /\/jde\/.*\.mafService/.test(response.url()), { timeout: 30_000 }),
      this.frame.getByRole('button', { name, exact: true }).click(),
    ]);
    if (!response.ok()) throw new Error(`Data Browser query returned HTTP ${response.status()}.`);
    const failure = await response.finished();
    if (failure) throw failure;
    await this.wait_for_idle();
    await this.messages.abort_on_errors('Data Browser query');
  }
}

/** Data Browser opens its controls at popup-page level instead of the application iframe. */
// Shared: Yes — reuse for Data Browser readiness and form actions across workflows.
export class DataBrowserForm extends LoadingPage {
  constructor(page: Page) { super(page); }

  /** Select Data Browser table mode before accepting a table name. */
  async prepare_table_mode() {
    const table = this.page.locator('#table');
    await this.wait_for_ready(table, 'Wait for Data Browser table mode');
    await table.check({ timeout: 30_000 });
    await this.verify_ready();
  }

  /** Require an open Data Browser popup in table mode with a blank table name. */
  async verify_ready() {
    if (this.page.isClosed()) throw new Error('The third-session Data Browser popup is closed.');
    await this.wait_for_ready(this.page.locator('#tableName'), 'Wait for Data Browser table-name input');
    await expect(this.page.locator('#table')).toBeChecked();
    await expect(this.page.locator('#tableName'), 'Leave Table Name blank until a future query').toHaveValue('');
  }
}

export interface BatchReportOptions {
  selection_submit?: 'button';
  submit_selection?: (form: JdeForm) => Promise<void>;
  selection_ready?: (form: JdeForm) => Promise<boolean>;
  prepare_selection?: (form: JdeForm, messages: JdeMessageProcessor) => Promise<void>;
  /** Prepare output concurrently, but wait here before submitting the report. */
  before_submit?: () => Promise<void>;
  /** Follow distinct output forms rather than replaying a recorded number of OK clicks. */
  max_output_forms?: number;
}

/** JDE option text uses nonbreaking spaces; compare the same normalized label used for discovery. */
export async function verify_report_field(option: Locator, field: RegExp | string, message: string) {
  const expected = typeof field === 'string' ? field.replace(/\s+/g, ' ').trim() : expect.stringMatching(field);
  await expect.poll(async () => (await option.allTextContents()).map(label => label.replace(/\s+/g, ' ').trim()), {
    message,
  }).toEqual([expected]);
}

export interface BatchCriterion {
  /** A set of candidate rows is bound by its selected field heading before editing. */
  row: number | readonly number[];
  field: RegExp | string;
  value: string;
  /** Multiple document/load numbers use the recorded List of Values literal dialog. */
  values?: readonly string[];
  /** Select the field by its table/alias label, since JDE reuses option values. */
  select_field?: boolean;
  comparison?: string;
  literal_button?: boolean;
}

export function report_numbers(values: readonly string[], description: string): string[] {
  const numbers = values.map(value => value.trim());
  if (!numbers.length || numbers.some(value => !/^\d+$/.test(value))
    || new Set(numbers.map(value => value.replace(/^0+(?=\d)/, ''))).size !== numbers.length) {
    throw new Error(`${description} requires nonblank, unique numeric identifiers.`);
  }
  return numbers;
}

/** Client-side literal editing only; never replay a report submission to recover this dialog. */
export async function set_literal_list(form: JdeForm, messages: JdeMessageProcessor, values: readonly string[], context: string) {
  const numbers = report_numbers(values, context);
  const list = form.frame.getByRole('tab', { name: 'List of Values', exact: true });
  const input = form.frame.locator('#LITtfList');
  await messages.action_and_continue(() => form.act(() => list.click()), () => input.isVisible(), `${context}: select List of Values`);
  // JDE's entry editor is LITtfList, but the saved list is lowercase litList.
  const capture_values = () => form.frame.locator('[id^="LIT"], #litList').filter({ visible: true }).evaluateAll(elements => {
    if (document.readyState === 'loading') return undefined;
    const values: string[] = [];
    let readable = false;
    for (const element of elements) {
      if (element instanceof HTMLSelectElement) {
        readable = true;
        for (const option of element.options) {
          const text = (option.textContent || '').trim();
          if (/^\d+$/.test(text)) values.push(text);
        }
      } else if (element instanceof HTMLTextAreaElement) {
        readable = true;
        values.push(...element.value.split(/[\s,;]+/).filter(value => /^\d+$/.test(value)));
      }
    }
    return readable ? values : undefined;
  });
  const read_values = async (): Promise<string[]> => {
    let last_navigation_error: unknown;
    try {
      const values = await capture_values();
      if (values !== undefined) return values;
    } catch (error) {
      if (!is_jde_navigation_interruption(error)) throw error;
      last_navigation_error = error;
    }
    let values: string[] | undefined;
    let failure: { error: unknown } | undefined;
    try {
      await expect.poll(async () => {
        try {
          await form.wait_for_idle();
          await messages.abort_on_errors(`${context}: read literal list after navigation`);
          values = await capture_values();
          return values !== undefined;
        } catch (error) {
          if (is_jde_navigation_interruption(error)) {
            last_navigation_error = error;
            return false;
          }
          failure = { error };
          return true;
        }
      }, { timeout: 15_000, intervals: [50, 100, 250, 500],
        message: `${context}: wait for a readable literal list after navigation` }).toBe(true);
    } catch (error) {
      throw new Error(`${context}: literal list remained unreadable; stopped without repeating Add or submitting the report.`, {
        cause: last_navigation_error ?? error,
      });
    }
    if (failure) throw failure.error;
    if (values === undefined) throw new Error(`${context}: literal list could not be read.`);
    return values;
  };
  if ((await read_values()).length) throw new Error(`${context}: List of Values contains existing entries; stopped rather than including unrequested records.`);
  const added: string[] = [];
  for (const number of numbers) {
    await form.act(() => input.fill(number));
    await expect(input).toHaveValue(number);
    added.push(number);
    await messages.action_and_continue(() => form.click_button('Add (Ctrl+Alt+A)'), async () =>
      JSON.stringify(await read_values()) === JSON.stringify(added), `${context}: add ${number}`);
    await expect.poll(read_values, { message: `${context}: verify only the requested list entries` }).toEqual(added);
  }
  await messages.action_and_continue(() => form.click_button('OK (Ctrl+Alt+O)'), () => input.isHidden(), `${context}: save List of Values`);
}

/** One report submission, with explicit literal and output-form destinations. */
// Shared: Yes — report workflows use one implementation for criteria, submission and output handling.
export class BatchReport {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  /** Select the configured version, apply verified criteria and await submission acknowledgement; close by default. */
  async run(config: { application: string; program: string; version: string }, criteria: BatchCriterion[], close = true,
    options: BatchReportOptions = {}) {
    const started = Date.now();
    if (!config.version || !criteria.length || criteria.some(c => {
      const rows = typeof c.row === 'number' ? [c.row] : c.row;
      return !rows.length || rows.some(row => !Number.isInteger(row) || row < 1) || !c.field;
    })) {
      throw new Error('A batch report requires its version and identified data-selection criteria.');
    }
    for (const criterion of criteria) if (criterion.values) report_numbers(criterion.values, 'Report List of Values');
    const program_field = this.form.frame.getByRole('textbox', { name: 'Program ID', exact: true });
    await this.form.wait_for_idle();
    await this.messages.abort_on_errors(`open ${config.program} batch versions`);
    if (!(await program_field.isVisible())) await new FastpathPage(this.page).navigate_to(config.application, program_field);
    else console.info(`[Batch Report] Reusing Batch Versions for ${config.program} / ${config.version}.`);
    await this.form.fill_field('Program ID', config.program);
    const version_filter = this.form.frame.getByRole('textbox', { name: 'Version', exact: true });
    await this.form.act(() => version_filter.fill(config.version));
    await this.messages.check_action(() => this.form.act(() => version_filter.press('Enter')), `find ${config.program} version`);
    await expect(program_field, 'Verify the current report program after finding its version').toHaveValue(config.program);
    await expect(version_filter, 'Verify the current report version').toHaveValue(config.version);
    await this.form.select_row(this.form.rows_matching_cells([config.version]), config.version);
    const selection = this.form.frame.getByRole('checkbox', { name: 'Data Selection', exact: true });
    await this.messages.action_and_continue(() => this.form.click_button('Select (Ctrl+Alt+S)'),
      () => selection.isVisible(), `select ${config.program} version`);
    await this.form.act(() => selection.check());
    await expect(selection).toBeChecked();
    const first_row = typeof criteria[0].row === 'number' ? criteria[0].row : criteria[0].row[0];
    // The Version Prompting Submit control can advance client-side; observe JDE
    // traffic for failure diagnostics without requiring a POST to exist.
    let selection_requests = 0;
    let selection_responses = 0;
    let selection_failure = '';
    const matches_selection = (request: Request) => request.method() === 'POST' && request.url().includes('/jde/E1VirtualClient.mafService');
    const on_selection_request = (request: Request) => { if (matches_selection(request)) selection_requests++; };
    const on_selection_response = (response: import('@playwright/test').Response) => {
      if (matches_selection(response.request())) {
        selection_responses++;
        if (!response.ok()) selection_failure = `HTTP ${response.status()}`;
      }
    };
    const on_selection_failure = (request: Request) => {
      if (matches_selection(request)) selection_failure = request.failure()?.errorText || 'request failed';
    };
    this.page.on('request', on_selection_request);
    this.page.on('response', on_selection_response);
    this.page.on('requestfailed', on_selection_failure);
    try {
      await this.messages.action_and_continue(
        () => options.submit_selection ? options.submit_selection(this.form) : options.selection_submit === 'button'
          ? this.form.click_button('Submit (Ctrl + Shift + U)')
          : this.form.act(() => this.form.frame.locator('a').filter({ hasText: /^Submit$/ }).click()),
        () => options.selection_ready ? options.selection_ready(this.form)
          : this.form.frame.locator(`#RightOperand${first_row}`).isVisible()
            .then(async visible => visible || await this.form.frame.locator(`#Select${first_row}`).isVisible()),
        `open ${config.program} data selection`);
    } catch (error) {
      console.error(`[Batch Report] ${config.program} data selection did not open: ${selection_requests} matching POST request(s), ${selection_responses} response(s)${selection_failure ? `; ${selection_failure}` : ''}. No Submit action was replayed.`);
      throw error;
    } finally {
      this.page.off('request', on_selection_request);
      this.page.off('response', on_selection_response);
      this.page.off('requestfailed', on_selection_failure);
    }
    await options.prepare_selection?.(this.form, this.messages);
    await this.heal_report_criteria(config.program, config.version, criteria);
    if (options.max_output_forms !== undefined) {
      await options.before_submit?.();
      await this.submit_output_forms(program_field, config.program, options.max_output_forms);
    } else {
      const printer = this.form.form_field('Printer Name');
      await this.messages.action_and_continue(() => this.form.click_button('OK (Ctrl+Alt+O)'),
        () => printer.isVisible(), `prepare ${config.program} output`);
      await options.before_submit?.();
      // Recheck loading and errors after waiting for a dependency in another session.
      await this.messages.action_and_continue(() => this.form.click_button('OK (Ctrl+Alt+O)'),
        () => program_field.isVisible(), `submit ${config.program}`);
    }
    if (close) await this.form.close_application(program_field);
    console.info(`[Batch Report] ${config.program} / ${config.version}: submission acknowledged in ${Date.now() - started}ms; Batch Versions ${close ? 'closed' : 'kept open'}.`);
    return { program: config.program, version: config.version, submission_acknowledged: true as const };
  }

  /** Capture visible output headings and controls together so navigation cannot mix forms. */
  private async output_snapshot() {
    try {
      return await this.form.frame.locator('body').evaluateAll((bodies, heading_selector) => {
        const body = bodies[0];
        if (!body || document.readyState === 'loading') return undefined;
        const visible = (element: Element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden';
        };
        const heading = Array.from(body.querySelectorAll(heading_selector)).filter(visible)
          .map(element => element.textContent || '').join(' ').replace(/\s+/g, ' ').trim();
        const controls = Array.from(body.querySelectorAll('input:not([type="hidden"]), select, textarea, button, [role="button"]')).filter(visible);
        const ok = controls.find(element => {
          const label = element.getAttribute('aria-label') || element.getAttribute('title')
            || element.getAttribute('value') || element.textContent;
          return label?.trim() === 'OK (Ctrl+Alt+O)' && !element.matches(':disabled, [aria-disabled="true"]');
        });
        if (!heading || !ok) return undefined;
        const fields = controls.filter(element => element === ok || element.matches('select, textarea, input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"])'))
          .map(element => [element.tagName, element.id, element.getAttribute('name'), element.getAttribute('type')]);
        return { heading, key: JSON.stringify([heading, fields]) };
      }, jde_locators.report_heading);
    } catch (error) {
      if (is_jde_navigation_interruption(error)) return undefined;
      throw error;
    }
  }

  /** Require a stable output identity before allowing another OK action. */
  private output_reader() {
    let previous: Awaited<ReturnType<BatchReport['output_snapshot']>>;
    let since = 0;
    return async () => {
      const current = await this.output_snapshot();
      if (!current || current.key !== previous?.key) {
        previous = current;
        since = Date.now();
        return undefined;
      }
      return Date.now() - since >= 250 ? current : undefined;
    };
  }

  /** Advance distinct output forms within the submission limit; never replay an unsettled OK. */
  private async submit_output_forms(inquiry: Locator, program: string, limit: number) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 10) throw new Error('Invalid report output form limit.');
    const submitted = new Set<string>();
    while (!(await inquiry.isVisible())) {
      const read_before = this.output_reader();
      let before: Awaited<ReturnType<BatchReport['output_snapshot']>>;
      let failure: { error: unknown } | undefined;
      await expect.poll(async () => {
        try {
          await this.form.wait_for_idle();
          await this.messages.abort_on_errors(`read ${program} output`);
          before = await read_before();
          return before !== undefined;
        } catch (error) {
          failure = { error };
          return true;
        }
      }, { timeout: 30_000, message: `Wait for a readable ${program} output form` }).toBe(true);
      if (failure) throw failure.error;
      if (!before || submitted.has(before.key) || submitted.size >= limit) {
        throw new Error(`${program} output did not advance; stopping without repeating a submission.`);
      }
      const current = before;
      submitted.add(current.key);
      const read_after = this.output_reader();
      console.info(`[Batch Report] ${program}: submitting "${current.heading}".`);
      await this.messages.action_and_continue(() => this.form.click_button('OK (Ctrl+Alt+O)'), async () => {
        if (await inquiry.isVisible()) return true;
        const after = await read_after();
        return after !== undefined && after.key !== current.key;
      }, `advance ${program} output`);
    }
  }

  /** Resolve every field binding before editing literals, rejecting missing or ambiguous operands. */
  private async resolve_criteria(criteria: BatchCriterion[]) {
    const labels = criteria.some(c => typeof c.row !== 'number')
      ? await this.form.frame.locator('body').evaluate(() => {
        const fields = new Map<number, string[]>();
        for (const element of document.querySelectorAll<HTMLSelectElement>('select[id^="LeftOperand"]')) {
          fields.set(Number(element.id.replace('LeftOperand', '')), [element.selectedOptions[0]?.textContent || '']);
        }
        // Locked clauses have no LeftOperand editor; read their visible row text.
        for (const element of document.querySelectorAll<HTMLInputElement>('input[type="checkbox"][id^="Select"]')) {
          const row = Number(element.id.replace('Select', ''));
          if (!fields.has(row)) fields.set(row, [...(element.closest('tr')?.cells || [])].map(cell => cell.textContent || ''));
        }
        return [...fields].map(([row, values]) => ({ row, fields: values.map(field => field.replace(/\s+/g, ' ').trim()) }));
      }) : [];
    const resolved = criteria.map(criterion => {
      if (typeof criterion.row === 'number') return { ...criterion, row: criterion.row };
      if (criterion.select_field) throw new Error('Choose field headings before binding report criteria by label.');
      const candidates = labels.filter(label => (criterion.row as readonly number[]).includes(label.row));
      const matches = candidates.filter(label => label.fields.some(field => typeof criterion.field === 'string'
        ? field === criterion.field : criterion.field.test(field)));
      if (matches.length !== 1) throw new Error(`Cannot bind report field ${criterion.field} to exactly one criterion. Selected fields: ${JSON.stringify(candidates)}.`);
      return { ...criterion, row: matches[0].row };
    });
    if (new Set(resolved.map(c => c.row)).size !== resolved.length) throw new Error('Multiple report values resolve to the same data-selection criterion.');
    return resolved.sort((a, b) => a.row - b.row);
  }

  /** Apply approved live Data Selection recovery; never retry a report submission. */
  // Shared: Yes — every BatchReport run applies this policy to its intended criteria.
  private async heal_report_criteria(program: string, version: string, criteria: BatchCriterion[]) {
    console.info(`[Live Healer] ${program} / ${version}: inspecting Data Selection before editing ${criteria.length} intended criterion/criteria.`);
    try {
      await this.form.wait_for_idle();
      await this.messages.abort_on_errors(`inspect ${program} data selection`);
      await this.log_selection_layout(program);
      const resolved = await this.resolve_criteria(criteria);
      console.info(`[Live Healer] ${program}: intended rows ${resolved.map(criterion => criterion.row).join(', ')}; other defaults remain unchanged.`);
      for (const criterion of resolved) {
        await this.unlock_criterion_if_needed(program, criterion);
        await this.set_criterion(criterion);
        console.info(`[Live Healer] ${program}: criterion ${criterion.row} input verified.`);
      }
      console.info(`[Live Healer] ${program}: criteria prepared; normal report submission may continue.`);
    } catch (error) {
      console.error(`[Live Healer] ${program}: stopped during Data Selection; no report submission was started by this healer. ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    }
  }

  /** Inspect every visible criterion without modifying version defaults or submitting the report. */
  // Shared: Yes — all batch reports use this selection snapshot for live layout evidence.
  private async log_selection_layout(program: string) {
    const rows = await this.form.frame.locator('input[type="checkbox"][id^="Select"]').evaluateAll(selectors =>
      selectors.map(selector => {
        const row = selector.closest('tr');
        const number = Number(selector.id.replace('Select', ''));
        const field = row?.querySelector<HTMLSelectElement>(`#LeftOperand${number}`)?.selectedOptions[0]?.textContent;
        return { row: number, field: field?.replace(/\s+/g, ' ').trim() || '[locked text]',
          locked: !row?.querySelector(`#RightOperand${number}`) };
      }));
    console.info(`[Live Healer] ${program}: visible criteria ${JSON.stringify(rows)}.`);
  }

  /** Unlock an intended input row only after its live label and locked state are verified. */
  // Shared: Yes — report pages retain ownership of which criteria are intended inputs.
  private async unlock_criterion_if_needed(program: string, criterion: Omit<BatchCriterion, 'row'> & { row: number }) {
    const operand = this.form.frame.locator(`#RightOperand${criterion.row}`);
    if (await operand.isVisible()) {
      console.info(`[Live Healer] ${program}: criterion ${criterion.row} is editable; no recovery action needed.`);
      return;
    }
    console.info(`[Live Healer] ${program}: criterion ${criterion.row} has no operand editor; inspecting its locked row.`);
    const selected = this.form.frame.locator(`#Select${criterion.row}`);
    if (!await selected.isVisible()) throw new Error(`${program} criterion ${criterion.row} has no editor or row selector.`);
    const row = selected.locator('xpath=ancestor::tr[1]');
    const fields = (await row.locator('td').allTextContents()).map(value => value.replace(/\s+/g, ' ').trim());
    const matches = fields.some(field => typeof criterion.field === 'string'
      ? field === criterion.field : criterion.field.test(field));
    if (!matches) throw new Error(`${program} criterion ${criterion.row} is locked but its field does not match ${criterion.field}.`);
    const checked = this.form.frame.locator('input[type="checkbox"][id^="Select"]:checked');
    if (await checked.count()) throw new Error(`${program} has preselected criteria; stopped before unlocking row ${criterion.row}.`);
    await this.form.act(() => selected.check());
    await expect(checked, `Unlock only ${program} criterion ${criterion.row}`).toHaveCount(1);
    const locked = this.form.frame.getByRole('checkbox', { name: 'Locked', exact: true });
    await this.messages.action_and_continue(() => this.form.click_button('Advanced'),
      () => locked.isVisible(), `inspect ${program} criterion ${criterion.row} properties`);
    await expect(locked, `${program} criterion ${criterion.row} must be locked`).toBeChecked();
    await this.form.act(() => locked.uncheck());
    await expect(locked).not.toBeChecked();
    await this.messages.action_and_continue(() => this.form.click_button('OK (Ctrl+Alt+O)'),
      () => operand.isVisible(), `unlock ${program} criterion ${criterion.row}`);
    await expect(operand).toBeVisible();
    // JDE can replace the selected row checkbox while rebuilding the unlocked
    // criterion. Read the current DOM snapshot without waiting for a stale row.
    const selected_after_unlock = await selected.evaluateAll(elements =>
      elements.some(element => element instanceof HTMLInputElement && element.checked));
    if (selected_after_unlock) await this.form.act(() => selected.uncheck());
    console.info(`[Live Healer] ${program}: criterion ${criterion.row} unlocked after field verification; operand editor is visible.`);
  }

  /** Set a verified criterion literal or value list without changing unrelated defaults. */
  private async set_criterion(criterion: Omit<BatchCriterion, 'row'> & { row: number }) {
    const left = this.form.frame.locator(`#LeftOperand${criterion.row}`);
    if (criterion.select_field) {
      const options = await left.locator('option').evaluateAll(elements => elements.map((element, index) => ({
        index, label: (element.textContent || '').replace(/\s+/g, ' ').trim(),
      })));
      const matches = options.filter(option => typeof criterion.field === 'string'
        ? option.label === criterion.field : criterion.field.test(option.label));
      if (matches.length !== 1) throw new Error(`Cannot select report criterion ${criterion.row}: expected one field matching ${criterion.field}, found ${matches.length}. Available fields: ${JSON.stringify(options)}.`);
      // Every business-column option can have value="9". Select the unique
      // matched option by its discovered index, never by that shared value.
      await this.form.act(() => left.selectOption({ index: matches[0].index }));
      console.info(`[Batch Report] Criterion ${criterion.row}: selected ${matches[0].label}.`);
    }
    await verify_report_field(left.locator('option:checked'), criterion.field, `Verify criterion ${criterion.row} before replacing its literal`);
    const comparison = this.form.frame.locator(`#Comparison${criterion.row}`);
    if (criterion.comparison !== undefined) await this.form.act(() => comparison.selectOption(criterion.comparison!));
    await expect(comparison, 'Require equality for each scoped report criterion').toHaveValue('0');
    const operand = this.form.frame.locator(`#RightOperand${criterion.row}`);
    const literal = this.form.frame.locator('#LITtf');
    const multiple = criterion.values !== undefined && criterion.values.length > 1;
    await this.messages.action_and_continue(() => this.form.act(() => operand.selectOption('Literal')),
      () => multiple ? this.form.frame.getByRole('tab', { name: 'List of Values', exact: true }).isVisible()
        : literal.isVisible(), `open report criterion ${criterion.row} literal`);
    if (multiple && criterion.values) {
      await set_literal_list(this.form, this.messages, criterion.values, `report criterion ${criterion.row}`);
      await expect.poll(async () => {
        const selected = await operand.locator('option:checked').evaluateAll(options => options.map(option => ({
          text: option.textContent || '', value: (option as HTMLOptionElement).value,
        })));
        return selected.length === 1 && (/\blist\b/i.test(selected[0].text)
          || [selected[0].text, selected[0].value].some(value =>
            JSON.stringify(value.match(/\d+/g)) === JSON.stringify(criterion.values)));
      }, { message: 'Verify the saved operand represents the requested List of Values' }).toBe(true);
      return;
    }
    // Blank F4981 flags and original type are valid literals, distinct from missing cells.
    const literal_value = criterion.value === '' ? ' ' : criterion.value;
    await this.form.act(() => literal.fill(literal_value));
    await expect(literal).toHaveValue(literal_value);
    await this.messages.action_and_continue(() => criterion.literal_button
      ? this.form.click_button('OK (Ctrl+Alt+O)') : this.form.act(() => literal.press('Enter')),
      () => literal.isHidden(), `save report criterion ${criterion.row} literal`);
    if (criterion.value) await expect(operand).toHaveValue(criterion.value);
    else await expect(operand.locator('option:checked')).toHaveText(/^\s*Blank\s*$/i);
  }
}
