import { expect, type Page } from '@playwright/test';
import { otc48Config } from '../../../config/OTC/48.config';
import { JdeForm } from '../../../common/form';
import { FastpathPage } from '../../../utils/Fastpath';
import { LoadingPage } from '../../../utils/Loading';
import { JdeMessageProcessor } from '../../../utils/jdeMessages';

export interface ApproveLoadResult {
  loadNumber: string;
  dateAccepted: string;
  approvalSubmitted: true;
}

/** Tender, accept and submit load approval in the existing main session. */
export class ApproveLoadPage {
  private readonly form: JdeForm;
  private readonly loading: LoadingPage;
  private readonly messages: JdeMessageProcessor;
  private loadNumber = '';
  private inquiryTitle = '';
  private tendered = false;
  private dateAccepted = '';
  private submitted = false;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.loading = new LoadingPage(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  async approve(loadNumber: string, dateAccepted = loadAcceptanceDate()): Promise<ApproveLoadResult> {
    validateAcceptanceDate(dateAccepted);
    await this.open(loadNumber);
    await this.tender();
    await this.acceptTender(dateAccepted);
    const result = await this.submitApproval();
    await this.close();
    return result;
  }

  private loadFilter() {
    // The recorded inquiry exposes one Load Number textbox, including QBE inputs.
    return this.form.frame.getByRole('textbox', { name: 'Load Number', exact: true });
  }

  async open(loadNumber: string) {
    if (!/^\d+$/.test(loadNumber)) throw new Error('A valid Load Build load number is required for approval.');
    this.loadNumber = loadNumber;
    this.tendered = false;
    this.dateAccepted = '';
    this.submitted = false;
    const { application, version } = otc48Config.approveLoad;
    await new FastpathPage(this.page).navigateTo(`${application} ${version}`, this.loadFilter());
    this.inquiryTitle = await this.form.readFormTitle();
    if (!this.inquiryTitle) throw new Error('Cannot identify the load approval inquiry.');
    await this.findAndSelectLoad();
  }

  private async findAndSelectLoad() {
    if (!this.loadNumber) throw new Error('Open the load approval inquiry first.');
    const filter = this.loadFilter();
    await this.loading.waitForReady(filter, 'Wait for load approval inquiry', this.form.frame);
    await this.form.act(() => filter.fill(this.loadNumber));
    await this.messages.checkAction(() => this.form.submitAction(() => filter.press('Enter')), `find load ${this.loadNumber}`);
    await expect(filter, 'Approval must target only the current load').toHaveValue(this.loadNumber);
    // Row-menu IDs identify the form, not its data grid. Resolve the actual grid
    // through its Load Number header instead of assuming the menu's 0_156 ID.
    const header = this.form.frame.locator('td.JSGridHeaderCell')
      .filter({ hasText: /^\s*Load\s*Number\s*$/ });
    await expect(header, 'Find the load inquiry Load Number column').toHaveCount(1, { timeout: 60_000 });
    const headerRowId = await header.locator('..').getAttribute('id');
    const gridId = headerRowId?.match(/^hdrRow([\w.-]+)$/)?.[1];
    if (!gridId) throw new Error('Cannot identify the load approval data grid.');
    const records = this.form.frame.locator(`input[type="checkbox"][name="grs${gridId}"]`);
    await expect(records, `Expected one fetched record for load ${this.loadNumber}`)
      .toHaveCount(1, { timeout: 60_000 });
    await expect(records).toBeVisible();
    const selectAll = this.form.frame.locator(`input[type="checkbox"][id="selectAll${gridId}"]`);
    await this.form.act(() => selectAll.check());
    await expect(records, 'Verify the current load record is selected').toBeChecked();
  }

  private async openRowMenu() {
    const rowMenu = this.form.frame.locator('a').filter({ hasText: /^Row$/ });
    await this.form.act(() => rowMenu.click());
    await this.form.act(() => this.form.frame.locator('#HE0_156hc_Row_Exit-HE0_181-Show').click());
  }

  private async inquiryReturned() {
    return await this.form.readFormTitle() === this.inquiryTitle
      && !(await this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true }).isVisible());
  }

  async tender() {
    if (!this.loadNumber || this.tendered) throw new Error('Open a load that has not already been tendered by this process.');
    await this.openRowMenu();
    await this.messages.actionAndContinue(
      () => this.form.act(() => this.form.frame.getByText('ODC Tender Load', { exact: true }).click()),
      () => this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true }).isVisible(), 'open tender load');
    await this.loading.waitForReady(this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true }),
      'Wait for Tender Load confirmation', this.form.frame);
    await this.messages.submitAndContinue('OK (Ctrl+Alt+O)', () => this.inquiryReturned(), 'tender load');
    this.tendered = true;
    console.info(`[Approve Load] Tendered load ${this.loadNumber}.`);
  }

  async acceptTender(dateAccepted = loadAcceptanceDate()) {
    if (!this.tendered || this.dateAccepted) throw new Error('Tender the load before accepting it, once only.');
    validateAcceptanceDate(dateAccepted);
    await this.findAndSelectLoad();
    await this.openRowMenu();
    await this.messages.actionAndContinue(
      () => this.form.act(() => this.form.frame.getByText('ODC Accept Tender', { exact: true }).click()),
      () => this.form.isFieldVisible('Date Accepted'), 'open accept tender');
    await this.form.verifyFieldVisible('Date Accepted');
    await this.form.fillField('Date Accepted', dateAccepted);
    await this.form.verifyFieldValue('Date Accepted', dateAccepted);
    await this.messages.submitAndContinue('OK (Ctrl+Alt+O)', () => this.inquiryReturned(), 'accept load tender');
    this.dateAccepted = dateAccepted;
    console.info(`[Approve Load] Accepted tender for load ${this.loadNumber} on ${dateAccepted}.`);
  }

  async submitApproval(): Promise<ApproveLoadResult> {
    if (!this.dateAccepted || this.submitted) throw new Error('Accept the tender before submitting load approval, once only.');
    await this.findAndSelectLoad();
    await this.openRowMenu();
    // This action returns to the same inquiry. Confirm only reported warnings.
    await this.messages.checkAction(
      () => this.form.submitAction(() => this.form.frame.getByText('Approve Load', { exact: true }).click()), 'approve load');
    await this.loading.waitForReady(this.loadFilter(), 'Wait for inquiry after load approval', this.form.frame);
    this.submitted = true;
    console.info(`[Approve Load] Approval action submitted for load ${this.loadNumber}.`);
    return { loadNumber: this.loadNumber, dateAccepted: this.dateAccepted, approvalSubmitted: true };
  }

  async close() {
    if (!this.submitted) throw new Error('Submit the load approval before closing this process.');
    await this.form.closeApplication(this.loadFilter());
  }
}

export function loadAcceptanceDate(): string {
  const date = process.env.OTC48_LOAD_ACCEPTED_DATE?.trim() || new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata', month: '2-digit', day: '2-digit', year: 'numeric',
  }).format(new Date());
  validateAcceptanceDate(date);
  return date;
}

function validateAcceptanceDate(value: string) {
  const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!parts) throw new Error('Date Accepted must be MM/DD/YYYY.');
  const [, month, day, year] = parts.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1000 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new Error('Date Accepted is not a valid calendar date.');
  }
}
