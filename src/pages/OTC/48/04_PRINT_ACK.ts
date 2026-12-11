import { expect, type Page } from '@playwright/test';
import { otc48Config } from '../../../config/OTC/48.config';
import { BatchReport, JdeForm, reportNumbers } from '../../../common/form';
import { printAckLocators } from '../../../common/locators';
import { FastpathPage } from '../../../utils/Fastpath';
import { LoadingPage } from '../../../utils/Loading';
import { JdeMessageProcessor } from '../../../utils/jdeMessages';

export interface PrintAckResult {
  orderNumber: string;
  program: string;
  version: string;
}

/** Submit the acknowledgment for the current order in the existing main session. */
export class PrintAckPage {
  private readonly form: JdeForm;
  private readonly loading: LoadingPage;
  private readonly messages: JdeMessageProcessor;
  private selectedOrder = '';
  private submitted?: PrintAckResult;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.loading = new LoadingPage(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  async printAcknowledgment(orderNumber: string): Promise<PrintAckResult> {
    if (!/^\d+$/.test(orderNumber)) throw new Error('A sales order number is required for acknowledgment printing.');
    await this.open();
    await this.selectVersion();
    await this.openDataSelection();
    await this.setOrderNumber(orderNumber);
    const result = await this.submit();
    await this.close();
    return result;
  }

  async printAcknowledgments(orderNumbers: readonly string[]) {
    const orders = reportNumbers(orderNumbers, 'Print ACK');
    if (orders.length === 1) return { orderNumbers: orders, ...await this.printAcknowledgment(orders[0]) };
    return { orderNumbers: orders, ...await new BatchReport(this.page).run(otc48Config.printAck, [
      { row: 1, field: /Document.*\(DOCO\)/i, value: orders[0], values: orders, comparison: '0' },
    ]) };
  }

  async open() {
    this.selectedOrder = '';
    this.submitted = undefined;
    await new FastpathPage(this.page).navigateTo(otc48Config.printAck.application, this.programField());
  }

  private programField() {
    return this.form.frame.getByRole('textbox', { name: 'Program ID', exact: true });
  }

  async selectVersion() {
    const { program, version } = otc48Config.printAck;
    await this.form.fillField('Program ID', program);
    // Version is a grid query field, not a header textbox.
    const versionFilter = this.form.frame.getByRole('textbox', { name: 'Version', exact: true })
      .and(this.form.frame.locator('input[name^="qbe"]'));
    await this.form.act(() => versionFilter.fill(version));
    await this.messages.checkAction(() => this.form.act(() => versionFilter.press('Enter')), 'find acknowledgment version');
    const row = this.form.rowsMatchingCells([version]);
    await expect(row, `Wait for acknowledgment version ${program} / ${version}`).toHaveCount(1, { timeout: 60_000 });
    await this.form.selectRow(row, version);
    await this.messages.actionAndContinue(() => this.form.clickButton('Select (Ctrl+Alt+S)'),
      () => this.form.frame.getByRole('checkbox', { name: 'Data Selection', exact: true }).isVisible(), 'select acknowledgment version');
    await this.loading.waitForReady(this.form.frame.getByRole('checkbox', { name: 'Data Selection', exact: true }),
      'Wait for acknowledgment version prompting', this.form.frame);
    await this.messages.abortOnErrors('select acknowledgment version');
  }

  async openDataSelection() {
    const selection = this.form.frame.getByRole('checkbox', { name: 'Data Selection', exact: true });
    await this.form.act(() => selection.check());
    await expect(selection).toBeChecked();
    await this.messages.actionAndContinue(
      () => this.form.act(() => this.form.frame.locator('a').filter({ hasText: /^Submit$/ }).click()),
      () => this.form.frame.locator(printAckLocators.orderLiteral).isVisible(), 'open acknowledgment data selection');
    await this.loading.waitForReady(this.form.frame.locator(printAckLocators.orderLiteral),
      'Wait for acknowledgment data selection', this.form.frame);
    await this.messages.abortOnErrors('open acknowledgment data selection');
  }

  async setOrderNumber(orderNumber: string) {
    if (!/^\d+$/.test(orderNumber)) throw new Error('A sales order number is required for acknowledgment data selection.');
    // The recorded first criterion is the document/order number. Do not apply an
    // order literal to a different field if someone changes the batch version.
    await expect(this.form.frame.locator(printAckLocators.leftOperand).locator('option:checked'))
      .toContainText(/Document.*\(DOCO\)/);
    await expect(this.form.frame.locator(printAckLocators.comparison)).toHaveValue('0');
    const operand = this.form.frame.locator(printAckLocators.orderLiteral);
    await this.form.act(() => operand.selectOption('Literal'));
    const literal = this.form.frame.locator(printAckLocators.literalField);
    await this.loading.waitForReady(literal, 'Wait for order-number literal entry', this.form.frame);
    await this.form.act(() => literal.fill(orderNumber));
    await expect(literal).toHaveValue(orderNumber);
    // Literal entry is a client-side dialog; it does not use the form-action POST endpoint.
    await this.messages.actionAndContinue(() => this.form.clickButton('OK (Ctrl+Alt+O)'),
      async () => !(await literal.isVisible()), 'save acknowledgment order literal');
    await expect(literal).toBeHidden({ timeout: 60_000 });
    await expect(operand, 'Verify the acknowledgment uses only the current sales order').toHaveValue(orderNumber);
    this.selectedOrder = orderNumber;
    console.info(`[Print ACK] Data selection set to order ${orderNumber}.`);
    await this.messages.actionAndContinue(() => this.form.clickButton('OK (Ctrl+Alt+O)'),
      () => this.form.isFieldVisible('Printer Name'), 'prepare acknowledgment output');
    await expect(operand).toBeHidden({ timeout: 60_000 });
    await this.form.verifyFieldVisible('Printer Name');
    await expect.poll(() => this.form.readFormTitle(), { timeout: 60_000 }).toBe('Printer Selection');
    await this.messages.abortOnErrors('prepare acknowledgment output');
  }

  async submit(): Promise<PrintAckResult> {
    if (!this.selectedOrder) throw new Error('Set the sales order literal before submitting its acknowledgment.');
    if (this.submitted) throw new Error('The acknowledgment has already been submitted by this process.');
    await this.form.verifyFieldVisible('Printer Name');
    // Confirm only reported warnings; stop as soon as Batch Versions returns.
    await this.messages.actionAndContinue(() => this.form.clickButton('OK (Ctrl+Alt+O)'),
      () => this.programField().isVisible(), 'submit acknowledgment');
    await this.loading.waitForReady(this.programField(), 'Wait for Batch Versions after acknowledgment submission', this.form.frame);
    await this.messages.abortOnErrors('submit acknowledgment');
    const { program, version } = otc48Config.printAck;
    this.submitted = { orderNumber: this.selectedOrder, program, version };
    console.info(`[Print ACK] Submitted ${program} / ${version} for order ${this.selectedOrder}.`);
    return this.submitted;
  }

  verifySubmitted(orderNumber: string) {
    expect(this.submitted?.orderNumber, 'Acknowledgment must be submitted for the current sales order').toBe(orderNumber);
  }

  async close() {
    await this.form.closeApplication(this.programField());
    console.info('[Main Session] Batch Versions closed using Close.');
  }
}
