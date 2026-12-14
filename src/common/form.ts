/** Reusable JDE application, popup and batch-report forms for all workflows. */
import { expect, type Locator, type Page, type Request } from '@playwright/test';
import { jdeLocators } from './locators';
import { LoadingPage } from '../utils/Loading';
import { FastpathPage } from '../utils/Fastpath';
import { JdeMessageProcessor, isJdeNavigationInterruption, type JdeErrorAllowance } from '../utils/jdeMessages';

/** Common controls inside JDE's application iframe. Keep screen-specific sequences in pages. */
export class JdeForm {
  readonly frame;
  private readonly loading: LoadingPage;

  constructor(private readonly page: Page, readonly errorAllowance?: JdeErrorAllowance) {
    // A FrameLocator resolves the current iframe again after JDE replaces a form.
    this.frame = page.frameLocator(jdeLocators.applicationFrame);
    this.loading = new LoadingPage(page);
  }

  /** Wait for both shell and application progress indicators; never click an overlay. */
  async waitForIdle() {
    await this.loading.waitForIdle(this.frame);
  }

  async act(action: () => Promise<unknown>) {
    await this.waitForIdle();
    await action();
    await this.waitForIdle();
    await new JdeMessageProcessor(this).abortOnErrors('complete JDE control action');
  }

  async clickButton(name: string) {
    await this.act(() => this.frame.getByRole('button', { name, exact: true }).click());
  }

  /** Exit through JDE's Close control and wait until this application's controls disappear. */
  async closeApplication(applicationControl: Locator) {
    await this.clickButton('Close (Ctrl+Alt+L)');
    await expect(applicationControl, 'Wait for the closed JDE application to disappear')
      .toBeHidden({ timeout: 60_000 });
  }

  /** Submit a server-backed action. The message processor checks the resulting UI separately. */
  async submitButton(name: string, description?: string) {
    await this.submitAction(() => this.frame.getByRole('button', { name, description, exact: true }).click(), name);
  }

  async submitLink(name: string) {
    await this.submitAction(() => this.frame.getByRole('link', { name, exact: true }).click(), name);
  }

  async cancelForm(destination: Locator, description: string) {
    await this.clickButton('Cancel (Ctrl+Alt+L)');
    await this.loading.waitForReady(destination, description, this.frame);
  }

  /** Shared response/loading checks for buttons and Enter in inquiry filters. */
  async submitAction(action: () => Promise<unknown>, description = 'JDE action') {
    await this.waitForIdle();
    // Arm the response listener before clicking so a fast response cannot be missed.
    // E1VirtualClient is the action endpoint observed in the recorded environment.
    let requests = 0;
    let requestFailure = '';
    const matches = (request: Request) => request.method() === 'POST' && request.url().includes('/jde/E1VirtualClient.mafService');
    const observed = (request: Request) => { if (matches(request)) requests++; };
    const failed = (request: Request) => { if (matches(request)) requestFailure = request.failure()?.errorText || 'Request failed'; };
    this.page.on('request', observed);
    this.page.on('requestfailed', failed);
    let response;
    try {
      [response] = await Promise.all([
        this.page.waitForResponse(response => matches(response.request()), { timeout: 30_000 }).catch(error => {
          if (!(error instanceof Error) || error.name !== 'TimeoutError') throw error;
          throw new Error(`[JDE] ${description}: no submission response within 30 seconds; ${requests} matching POST request(s) observed on this page.${requestFailure ? ` Network failure: ${requestFailure}.` : ''} The submission outcome is unknown; stopped without repeating the action. Check JDE server/network availability and the record before resubmitting.`, { cause: error });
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
    await this.waitForIdle();
    await new JdeMessageProcessor(this).abortOnErrors('complete JDE submission');
  }

  async fillField(name: string, value: string) {
    await this.fillControl(this.formField(name), value);
  }

  async fillControl(field: Locator, value: string) {
    await this.waitForIdle();
    await field.fill(value, { timeout: 30_000 });
    // JDE runs field-exit validation and dependent-field updates when focus leaves.
    await field.press('Tab', { timeout: 30_000 });
    await this.waitForIdle();
    await new JdeMessageProcessor(this).abortOnErrors('validate JDE field');
  }

  async verifyFieldVisible(name: string) {
    // Use a field unique to the destination form to wait for an actual screen transition.
    await this.loading.waitForReady(this.formField(name), `Wait for field ${name}`, this.frame);
  }

  async readField(name: string) {
    await this.verifyFieldVisible(name);
    // JDE pads fields such as business units; callers should receive the usable value.
    return (await this.formField(name).inputValue()).trim();
  }

  async verifyFieldValue(name: string, value: string) {
    const escaped = value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await expect(this.formField(name)).toHaveValue(new RegExp(`^\\s*${escaped}\\s*$`));
  }

  async isFieldVisible(name: string) {
    // This is a snapshot probe for polling callbacks, rather than a wait/assertion.
    return this.formField(name).isVisible();
  }

  async readFormTitle() {
    // Snapshot reads must return an empty title during a transition, not wait on a missing node.
    const titles = await this.frame.locator(jdeLocators.formHeading).allTextContents().catch(error => {
      if (/Execution context was destroyed|Frame was detached|frame was detached/.test(String(error))) return [];
      throw error;
    });
    return titles.join(' ').replace(/\s+/g, ' ').trim();
  }

  /** Match a record's own cells, excluding JDE's enclosing layout-table rows. */
  rowsMatchingCells(values: string[]) {
    let rows = this.frame.getByRole('row');
    for (const value of values) {
      const escaped = value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      rows = rows.filter({ has: this.frame.locator(':scope > td')
        .filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`) }) });
    }
    return rows;
  }

  /** Activate the record itself before checking its row selector. */
  async selectRow(row: Locator, cellValue: string) {
    await expect(row, `Wait for one record containing ${cellValue}`).toHaveCount(1, { timeout: 60_000 });
    const escaped = cellValue.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cell = row.locator(':scope > td').filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`) });
    await expect(cell, `Find the record cell ${cellValue}`).toHaveCount(1);
    await this.act(() => cell.click({ timeout: 15_000 }));
    // P43070 exposes an unnamed checkbox; scoping to the data row also excludes Select All.
    const checkbox = row.getByRole('checkbox');
    await expect(checkbox, 'Find one checkbox in the selected record').toHaveCount(1);
    await expect(checkbox).toBeEnabled({ timeout: 15_000 });
    await this.act(() => checkbox.check({ timeout: 15_000 }));
    await expect(checkbox).toBeChecked({ timeout: 15_000 });
  }

  formField(name: string) {
    // JDE query-by-example inputs can share the header field's accessible name.
    // Excluding qbe inputs preserves strict matching without choosing an arbitrary first match.
    return this.frame.getByRole('textbox', { name, exact: true })
      .and(this.frame.locator(jdeLocators.formTextField));
  }
}

/** Page-level equivalent of JdeForm for Data Browser's separate windows. */
export class JdePopupForm {
  readonly errorAllowance = undefined;
  readonly frame: Page;
  readonly messages: JdeMessageProcessor;
  private readonly loading: LoadingPage;

  constructor(page: Page) {
    this.frame = page;
    this.loading = new LoadingPage(page);
    this.messages = new JdeMessageProcessor(this);
  }

  async waitForIdle() { await this.loading.waitForIdle(); }

  async act(action: () => Promise<unknown>) {
    await this.waitForIdle();
    await action();
    await this.waitForIdle();
    await this.messages.abortOnErrors('Data Browser action');
  }

  async submitButton(name: string, description?: string) {
    await this.act(() => this.frame.getByRole('button', { name, description, exact: true }).click());
  }

  async query(name: string) {
    await this.waitForIdle();
    const [response] = await Promise.all([
      this.frame.waitForResponse(response => response.request().method() === 'POST'
        && /\/jde\/.*\.mafService/.test(response.url()), { timeout: 30_000 }),
      this.frame.getByRole('button', { name, exact: true }).click(),
    ]);
    if (!response.ok()) throw new Error(`Data Browser query returned HTTP ${response.status()}.`);
    const failure = await response.finished();
    if (failure) throw failure;
    await this.waitForIdle();
    await this.messages.abortOnErrors('Data Browser query');
  }
}

/** Data Browser opens its controls at popup-page level instead of the application iframe. */
export class DataBrowserForm extends LoadingPage {
  constructor(page: Page) { super(page); }

  async prepareTableMode() {
    const table = this.page.locator('#table');
    await this.waitForReady(table, 'Wait for Data Browser table mode');
    await table.check({ timeout: 30_000 });
    await this.verifyReady();
  }

  async verifyReady() {
    if (this.page.isClosed()) throw new Error('The third-session Data Browser popup is closed.');
    await this.waitForReady(this.page.locator('#tableName'), 'Wait for Data Browser table-name input');
    await expect(this.page.locator('#table')).toBeChecked();
    await expect(this.page.locator('#tableName'), 'Leave Table Name blank until a future query').toHaveValue('');
  }
}

export interface BatchReportOptions {
  selectionSubmit?: 'button';
  submitSelection?: (form: JdeForm) => Promise<void>;
  selectionReady?: (form: JdeForm) => Promise<boolean>;
  prepareSelection?: (form: JdeForm, messages: JdeMessageProcessor) => Promise<void>;
  /** Prepare output concurrently, but wait here before submitting the report. */
  beforeSubmit?: () => Promise<void>;
  /** Follow distinct output forms rather than replaying a recorded number of OK clicks. */
  maxOutputForms?: number;
}

/** JDE option text uses nonbreaking spaces; compare the same normalized label used for discovery. */
export async function verifyReportField(option: Locator, field: RegExp | string, message: string) {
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
  selectField?: boolean;
  comparison?: string;
  literalButton?: boolean;
}

export function reportNumbers(values: readonly string[], description: string): string[] {
  const numbers = values.map(value => value.trim());
  if (!numbers.length || numbers.some(value => !/^\d+$/.test(value))
    || new Set(numbers.map(value => value.replace(/^0+(?=\d)/, ''))).size !== numbers.length) {
    throw new Error(`${description} requires nonblank, unique numeric identifiers.`);
  }
  return numbers;
}

/** Client-side literal editing only; never replay a report submission to recover this dialog. */
export async function setLiteralList(form: JdeForm, messages: JdeMessageProcessor, values: readonly string[], context: string) {
  const numbers = reportNumbers(values, context);
  const list = form.frame.getByRole('tab', { name: 'List of Values', exact: true });
  const input = form.frame.locator('#LITtfList');
  await messages.actionAndContinue(() => form.act(() => list.click()), () => input.isVisible(), `${context}: select List of Values`);
  // JDE's entry editor is LITtfList, but the saved list is lowercase litList.
  const captureValues = () => form.frame.locator('[id^="LIT"], #litList').filter({ visible: true }).evaluateAll(elements => {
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
  const readValues = async (): Promise<string[]> => {
    let lastNavigationError: unknown;
    try {
      const values = await captureValues();
      if (values !== undefined) return values;
    } catch (error) {
      if (!isJdeNavigationInterruption(error)) throw error;
      lastNavigationError = error;
    }
    let values: string[] | undefined;
    let failure: { error: unknown } | undefined;
    try {
      await expect.poll(async () => {
        try {
          await form.waitForIdle();
          await messages.abortOnErrors(`${context}: read literal list after navigation`);
          values = await captureValues();
          return values !== undefined;
        } catch (error) {
          if (isJdeNavigationInterruption(error)) {
            lastNavigationError = error;
            return false;
          }
          failure = { error };
          return true;
        }
      }, { timeout: 15_000, intervals: [50, 100, 250, 500],
        message: `${context}: wait for a readable literal list after navigation` }).toBe(true);
    } catch (error) {
      throw new Error(`${context}: literal list remained unreadable; stopped without repeating Add or submitting the report.`, {
        cause: lastNavigationError ?? error,
      });
    }
    if (failure) throw failure.error;
    if (values === undefined) throw new Error(`${context}: literal list could not be read.`);
    return values;
  };
  if ((await readValues()).length) throw new Error(`${context}: List of Values contains existing entries; stopped rather than including unrequested records.`);
  const added: string[] = [];
  for (const number of numbers) {
    await form.act(() => input.fill(number));
    await expect(input).toHaveValue(number);
    added.push(number);
    await messages.actionAndContinue(() => form.clickButton('Add (Ctrl+Alt+A)'), async () =>
      JSON.stringify(await readValues()) === JSON.stringify(added), `${context}: add ${number}`);
    await expect.poll(readValues, { message: `${context}: verify only the requested list entries` }).toEqual(added);
  }
  await messages.actionAndContinue(() => form.clickButton('OK (Ctrl+Alt+O)'), () => input.isHidden(), `${context}: save List of Values`);
}

/** One report submission, with explicit literal and output-form destinations. */
export class BatchReport {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  async run(config: { application: string; program: string; version: string }, criteria: BatchCriterion[], close = true,
    options: BatchReportOptions = {}) {
    const started = Date.now();
    if (!config.version || !criteria.length || criteria.some(c => {
      const rows = typeof c.row === 'number' ? [c.row] : c.row;
      return !rows.length || rows.some(row => !Number.isInteger(row) || row < 1) || !c.field;
    })) {
      throw new Error('A batch report requires its version and identified data-selection criteria.');
    }
    for (const criterion of criteria) if (criterion.values) reportNumbers(criterion.values, 'Report List of Values');
    const programField = this.form.frame.getByRole('textbox', { name: 'Program ID', exact: true });
    await this.form.waitForIdle();
    await this.messages.abortOnErrors(`open ${config.program} batch versions`);
    if (!(await programField.isVisible())) await new FastpathPage(this.page).navigateTo(config.application, programField);
    else console.info(`[Batch Report] Reusing Batch Versions for ${config.program} / ${config.version}.`);
    await this.form.fillField('Program ID', config.program);
    const versionFilter = this.form.frame.getByRole('textbox', { name: 'Version', exact: true });
    await this.form.act(() => versionFilter.fill(config.version));
    await this.messages.checkAction(() => this.form.act(() => versionFilter.press('Enter')), `find ${config.program} version`);
    await expect(programField, 'Verify the current report program after finding its version').toHaveValue(config.program);
    await expect(versionFilter, 'Verify the current report version').toHaveValue(config.version);
    await this.form.selectRow(this.form.rowsMatchingCells([config.version]), config.version);
    const selection = this.form.frame.getByRole('checkbox', { name: 'Data Selection', exact: true });
    await this.messages.actionAndContinue(() => this.form.clickButton('Select (Ctrl+Alt+S)'),
      () => selection.isVisible(), `select ${config.program} version`);
    await this.form.act(() => selection.check());
    await expect(selection).toBeChecked();
    const firstRow = typeof criteria[0].row === 'number' ? criteria[0].row : criteria[0].row[0];
    await this.messages.actionAndContinue(
      () => options.submitSelection ? options.submitSelection(this.form) : options.selectionSubmit === 'button'
        ? this.form.clickButton('Submit (Ctrl + Shift + U)')
        : this.form.act(() => this.form.frame.locator('a').filter({ hasText: /^Submit$/ }).click()),
      () => options.selectionReady ? options.selectionReady(this.form)
        : this.form.frame.locator(`#RightOperand${firstRow}`).isVisible(), `open ${config.program} data selection`);
    await options.prepareSelection?.(this.form, this.messages);
    const resolved = await this.resolveCriteria(criteria);
    for (const criterion of resolved) await this.setCriterion(criterion);
    if (options.maxOutputForms !== undefined) {
      await options.beforeSubmit?.();
      await this.submitOutputForms(programField, config.program, options.maxOutputForms);
    } else {
      const printer = this.form.formField('Printer Name');
      await this.messages.actionAndContinue(() => this.form.clickButton('OK (Ctrl+Alt+O)'),
        () => printer.isVisible(), `prepare ${config.program} output`);
      await options.beforeSubmit?.();
      // Recheck loading and errors after waiting for a dependency in another session.
      await this.messages.actionAndContinue(() => this.form.clickButton('OK (Ctrl+Alt+O)'),
        () => programField.isVisible(), `submit ${config.program}`);
    }
    if (close) await this.form.closeApplication(programField);
    console.info(`[Batch Report] ${config.program} / ${config.version}: submission acknowledged in ${Date.now() - started}ms; Batch Versions ${close ? 'closed' : 'kept open'}.`);
    return { program: config.program, version: config.version, submissionAcknowledged: true as const };
  }

  private async outputSnapshot() {
    try {
      return await this.form.frame.locator('body').evaluateAll((bodies, headingSelector) => {
        const body = bodies[0];
        if (!body || document.readyState === 'loading') return undefined;
        const visible = (element: Element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden';
        };
        const heading = Array.from(body.querySelectorAll(headingSelector)).filter(visible)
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
      }, jdeLocators.reportHeading);
    } catch (error) {
      if (isJdeNavigationInterruption(error)) return undefined;
      throw error;
    }
  }

  private outputReader() {
    let previous: Awaited<ReturnType<BatchReport['outputSnapshot']>>;
    let since = 0;
    return async () => {
      const current = await this.outputSnapshot();
      if (!current || current.key !== previous?.key) {
        previous = current;
        since = Date.now();
        return undefined;
      }
      return Date.now() - since >= 250 ? current : undefined;
    };
  }

  private async submitOutputForms(inquiry: Locator, program: string, limit: number) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 10) throw new Error('Invalid report output form limit.');
    const submitted = new Set<string>();
    while (!(await inquiry.isVisible())) {
      const readBefore = this.outputReader();
      let before: Awaited<ReturnType<BatchReport['outputSnapshot']>>;
      let failure: { error: unknown } | undefined;
      await expect.poll(async () => {
        try {
          await this.form.waitForIdle();
          await this.messages.abortOnErrors(`read ${program} output`);
          before = await readBefore();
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
      const readAfter = this.outputReader();
      console.info(`[Batch Report] ${program}: submitting "${current.heading}".`);
      await this.messages.actionAndContinue(() => this.form.clickButton('OK (Ctrl+Alt+O)'), async () => {
        if (await inquiry.isVisible()) return true;
        const after = await readAfter();
        return after !== undefined && after.key !== current.key;
      }, `advance ${program} output`);
    }
  }

  private async resolveCriteria(criteria: BatchCriterion[]) {
    const labels = criteria.some(c => typeof c.row !== 'number')
      ? await this.form.frame.locator('select[id^="LeftOperand"]').evaluateAll(selects => selects.map(element => {
        const select = element as HTMLSelectElement;
        return { row: Number(select.id.replace('LeftOperand', '')), field: (select.selectedOptions[0]?.textContent || '').replace(/\s+/g, ' ').trim() };
      })) : [];
    const resolved = criteria.map(criterion => {
      if (typeof criterion.row === 'number') return { ...criterion, row: criterion.row };
      if (criterion.selectField) throw new Error('Choose field headings before binding report criteria by label.');
      const candidates = labels.filter(label => (criterion.row as readonly number[]).includes(label.row));
      const matches = candidates.filter(label => typeof criterion.field === 'string'
        ? label.field === criterion.field : criterion.field.test(label.field));
      if (matches.length !== 1) throw new Error(`Cannot bind report field ${criterion.field} to exactly one criterion. Selected fields: ${JSON.stringify(candidates)}.`);
      return { ...criterion, row: matches[0].row };
    });
    if (new Set(resolved.map(c => c.row)).size !== resolved.length) throw new Error('Multiple report values resolve to the same data-selection criterion.');
    return resolved.sort((a, b) => a.row - b.row);
  }

  private async setCriterion(criterion: Omit<BatchCriterion, 'row'> & { row: number }) {
    const left = this.form.frame.locator(`#LeftOperand${criterion.row}`);
    if (criterion.selectField) {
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
    await verifyReportField(left.locator('option:checked'), criterion.field, `Verify criterion ${criterion.row} before replacing its literal`);
    const comparison = this.form.frame.locator(`#Comparison${criterion.row}`);
    if (criterion.comparison !== undefined) await this.form.act(() => comparison.selectOption(criterion.comparison!));
    await expect(comparison, 'Require equality for each scoped report criterion').toHaveValue('0');
    const operand = this.form.frame.locator(`#RightOperand${criterion.row}`);
    const literal = this.form.frame.locator('#LITtf');
    const multiple = criterion.values !== undefined && criterion.values.length > 1;
    await this.messages.actionAndContinue(() => this.form.act(() => operand.selectOption('Literal')),
      () => multiple ? this.form.frame.getByRole('tab', { name: 'List of Values', exact: true }).isVisible()
        : literal.isVisible(), `open report criterion ${criterion.row} literal`);
    if (multiple && criterion.values) {
      await setLiteralList(this.form, this.messages, criterion.values, `report criterion ${criterion.row}`);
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
    const literalValue = criterion.value === '' ? ' ' : criterion.value;
    await this.form.act(() => literal.fill(literalValue));
    await expect(literal).toHaveValue(literalValue);
    await this.messages.actionAndContinue(() => criterion.literalButton
      ? this.form.clickButton('OK (Ctrl+Alt+O)') : this.form.act(() => literal.press('Enter')),
      () => literal.isHidden(), `save report criterion ${criterion.row} literal`);
    if (criterion.value) await expect(operand).toHaveValue(criterion.value);
    else await expect(operand.locator('option:checked')).toHaveText(/^\s*Blank\s*$/i);
  }
}
