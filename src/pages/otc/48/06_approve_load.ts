// File role: Implements JDE page interactions for the OTC48 process in 06_approve_load.ts.

import { expect, type Page } from '@playwright/test';
import { otc48_config } from '../../../config/otc/48.config';
import { JdeForm } from '../../../common/form';
import { FastpathPage } from '../../../utils/fastpath';
import { LoadingPage } from '../../../utils/loading';
import { JdeMessageProcessor } from '../../../utils/jde_messages';

export interface ApproveLoadResult {
  load_number: string;
  date_accepted: string;
  approval_submitted: true;
}

/** Tender, accept and submit load approval in the existing main session. */
export class ApproveLoadPage {
  private readonly form: JdeForm;
  private readonly loading: LoadingPage;
  private readonly messages: JdeMessageProcessor;
  private load_number = '';
  private inquiry_title = '';
  private tendered = false;
  private date_accepted = '';
  private submitted = false;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.loading = new LoadingPage(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  /** Tender, accept and submit approval for the current load in the existing session. */
  async approve(load_number: string, date_accepted = load_acceptance_date()): Promise<ApproveLoadResult> {
    validate_acceptance_date(date_accepted);
    await this.open(load_number);
    await this.tender();
    await this.accept_tender(date_accepted);
    const result = await this.submit_approval();
    await this.close();
    return result;
  }

  private load_filter() {
    // Work with Loads can expose a same-named header depending on the query layout.
    return this.form.frame.getByRole('textbox', { name: 'Load Number', exact: true })
      .and(this.form.frame.locator('input[name^="qbe"]'));
  }

  async open(load_number: string) {
    if (!/^\d+$/.test(load_number)) throw new Error('A valid Load Build load number is required for approval.');
    this.load_number = load_number;
    this.tendered = false;
    this.date_accepted = '';
    this.submitted = false;
    const { application, version } = otc48_config.approve_load;
    await new FastpathPage(this.page).navigate_to(`${application} ${version}`, this.load_filter());
    this.inquiry_title = await this.form.read_form_title();
    if (!this.inquiry_title) throw new Error('Cannot identify the load approval inquiry.');
    await this.find_and_select_load();
  }

  private async find_and_select_load() {
    if (!this.load_number) throw new Error('Open the load approval inquiry first.');
    const filter = this.load_filter();
    await this.loading.wait_for_ready(filter, 'Wait for load approval inquiry', this.form.frame);
    await this.form.act(() => filter.fill(this.load_number));
    await this.messages.check_action(() => this.form.submit_action(() => filter.press('Enter')), `find load ${this.load_number}`);
    await expect(filter, 'Approval must target only the current load').toHaveValue(this.load_number);
    // Row-menu IDs identify the form, not its data grid. Resolve the actual grid
    // through its Load Number header instead of assuming the menu's 0_156 ID.
    const header = this.form.frame.locator('td.JSGridHeaderCell')
      .filter({ hasText: /^\s*Load\s*Number\s*$/ });
    await expect(header, 'Find the load inquiry Load Number column').toHaveCount(1, { timeout: 60_000 });
    const header_row_id = await header.locator('..').getAttribute('id');
    const grid_id = header_row_id?.match(/^hdrRow([\w.-]+)$/)?.[1];
    if (!grid_id) throw new Error('Cannot identify the load approval data grid.');
    const records = this.form.frame.locator(`input[type="checkbox"][name="grs${grid_id}"]`);
    await expect(records, `Expected one fetched record for load ${this.load_number}`)
      .toHaveCount(1, { timeout: 60_000 });
    await expect(records).toBeVisible();
    const select_all = this.form.frame.locator(`input[type="checkbox"][id="selectAll${grid_id}"]`);
    await this.form.act(() => select_all.check());
    await expect(records, 'Verify the current load record is selected').toBeChecked();
  }

  private async open_row_menu() {
    const row_menu = this.form.frame.locator('a').filter({ hasText: /^Row$/ });
    await this.form.act(() => row_menu.click());
    await this.form.act(() => this.form.frame.locator('#HE0_156hc_Row_Exit-HE0_181-Show').click());
  }

  private async inquiry_returned() {
    return await this.form.read_form_title() === this.inquiry_title
      && !(await this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true }).isVisible());
  }

  /** Tender the selected load and require the recorded inquiry destination. */
  async tender() {
    if (!this.load_number || this.tendered) throw new Error('Open a load that has not already been tendered by this process.');
    await this.open_row_menu();
    await this.messages.action_and_continue(
      () => this.form.act(() => this.form.frame.getByText('ODC Tender Load', { exact: true }).click()),
      () => this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true }).isVisible(), 'open tender load');
    await this.loading.wait_for_ready(this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true }),
      'Wait for Tender Load confirmation', this.form.frame);
    await this.messages.submit_and_continue('OK (Ctrl+Alt+O)', () => this.inquiry_returned(), 'tender load');
    this.tendered = true;
    console.info(`[Approve Load] Tendered load ${this.load_number}.`);
  }

  /** Validate Date Accepted and save the tender acceptance through shared message checks. */
  async accept_tender(date_accepted = load_acceptance_date()) {
    if (!this.tendered || this.date_accepted) throw new Error('Tender the load before accepting it, once only.');
    validate_acceptance_date(date_accepted);
    await this.find_and_select_load();
    await this.open_row_menu();
    await this.messages.action_and_continue(
      () => this.form.act(() => this.form.frame.getByText('ODC Accept Tender', { exact: true }).click()),
      () => this.form.is_field_visible('Date Accepted'), 'open accept tender');
    await this.form.verify_field_visible('Date Accepted');
    await this.form.fill_field('Date Accepted', date_accepted);
    await this.form.verify_field_value('Date Accepted', date_accepted);
    await this.messages.submit_and_continue('OK (Ctrl+Alt+O)', () => this.inquiry_returned(), 'accept load tender');
    this.date_accepted = date_accepted;
    console.info(`[Approve Load] Accepted tender for load ${this.load_number} on ${date_accepted}.`);
  }

  /** Submit approval once; returning to inquiry acknowledges the action. */
  async submit_approval(): Promise<ApproveLoadResult> {
    if (!this.date_accepted || this.submitted) throw new Error('Accept the tender before submitting load approval, once only.');
    await this.find_and_select_load();
    await this.open_row_menu();
    // This action returns to the same inquiry. Confirm only reported warnings.
    await this.messages.check_action(
      () => this.form.submit_action(() => this.form.frame.getByText('Approve Load', { exact: true }).click()), 'approve load');
    await this.loading.wait_for_ready(this.load_filter(), 'Wait for inquiry after load approval', this.form.frame);
    this.submitted = true;
    console.info(`[Approve Load] Approval action submitted for load ${this.load_number}.`);
    return { load_number: this.load_number, date_accepted: this.date_accepted, approval_submitted: true };
  }

  async close() {
    if (!this.submitted) throw new Error('Submit the load approval before closing this process.');
    await this.form.close_application(this.load_filter());
  }
}

export function load_acceptance_date(): string {
  const date = process.env.OTC48_LOAD_ACCEPTED_DATE?.trim() || new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata', month: '2-digit', day: '2-digit', year: 'numeric',
  }).format(new Date());
  validate_acceptance_date(date);
  return date;
}

function validate_acceptance_date(value: string) {
  const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!parts) throw new Error('Date Accepted must be MM/DD/YYYY.');
  const [, month, day, year] = parts.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1000 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new Error('Date Accepted is not a valid calendar date.');
  }
}
