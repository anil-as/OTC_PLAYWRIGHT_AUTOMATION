// File role: Implements JDE page interactions for the OTC48 process in 04_print_ack.ts.

import { expect, type Page } from '@playwright/test';
import { otc48_config } from '../../../config/otc/48.config';
import { BatchReport, JdeForm, report_numbers } from '../../../common/form';
import { print_ack_locators } from '../../../common/locators';
import { FastpathPage } from '../../../utils/fastpath';
import { LoadingPage } from '../../../utils/loading';
import { JdeMessageProcessor } from '../../../utils/jde_messages';

export interface PrintAckResult {
  order_number: string;
  program: string;
  version: string;
}

/** Submit the acknowledgment for the current order in the existing main session. */
export class PrintAckPage {
  private readonly form: JdeForm;
  private readonly loading: LoadingPage;
  private readonly messages: JdeMessageProcessor;
  private selected_order = '';
  private submitted?: PrintAckResult;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.loading = new LoadingPage(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  /** Submit the configured acknowledgment for one current order, then close Batch Versions. */
  async print_acknowledgment(order_number: string): Promise<PrintAckResult> {
    if (!/^\d+$/.test(order_number)) throw new Error('A sales order number is required for acknowledgment printing.');
    await this.open();
    await this.select_version();
    await this.open_data_selection();
    await this.set_order_number(order_number);
    const result = await this.submit();
    await this.close();
    return result;
  }

  /** Use one order value list for a batch while preserving the remaining version defaults. */
  async print_acknowledgments(order_numbers: readonly string[]) {
    const orders = report_numbers(order_numbers, 'Print ACK');
    if (orders.length === 1) return { order_numbers: orders, ...await this.print_acknowledgment(orders[0]) };
    return { order_numbers: orders, ...await new BatchReport(this.page).run(otc48_config.print_ack, [
      { row: 1, field: /Document.*\(DOCO\)/i, value: orders[0], values: orders, comparison: '0' },
    ]) };
  }

  async open() {
    this.selected_order = '';
    this.submitted = undefined;
    await new FastpathPage(this.page).navigate_to(otc48_config.print_ack.application, this.program_field());
  }

  private program_field() {
    return this.form.frame.getByRole('textbox', { name: 'Program ID', exact: true });
  }

  /** Query and verify the configured program/version before opening its criteria. */
  async select_version() {
    const { program, version } = otc48_config.print_ack;
    await this.form.fill_field('Program ID', program);
    // Version is a grid query field, not a header textbox.
    const version_filter = this.form.frame.getByRole('textbox', { name: 'Version', exact: true })
      .and(this.form.frame.locator('input[name^="qbe"]'));
    await this.form.act(() => version_filter.fill(version));
    await this.messages.check_action(() => this.form.act(() => version_filter.press('Enter')), 'find acknowledgment version');
    const row = this.form.rows_matching_cells([version]);
    await expect(row, `Wait for acknowledgment version ${program} / ${version}`).toHaveCount(1, { timeout: 60_000 });
    await this.form.select_row(row, version);
    await this.messages.action_and_continue(() => this.form.click_button('Select (Ctrl+Alt+S)'),
      () => this.form.frame.getByRole('checkbox', { name: 'Data Selection', exact: true }).isVisible(), 'select acknowledgment version');
    await this.loading.wait_for_ready(this.form.frame.getByRole('checkbox', { name: 'Data Selection', exact: true }),
      'Wait for acknowledgment version prompting', this.form.frame);
    await this.messages.abort_on_errors('select acknowledgment version');
  }

  async open_data_selection() {
    const selection = this.form.frame.getByRole('checkbox', { name: 'Data Selection', exact: true });
    await this.form.act(() => selection.check());
    await expect(selection).toBeChecked();
    await this.messages.action_and_continue(
      () => this.form.act(() => this.form.frame.locator('a').filter({ hasText: /^Submit$/ }).click()),
      () => this.form.frame.locator(print_ack_locators.order_literal).isVisible(), 'open acknowledgment data selection');
    await this.loading.wait_for_ready(this.form.frame.locator(print_ack_locators.order_literal),
      'Wait for acknowledgment data selection', this.form.frame);
    await this.messages.abort_on_errors('open acknowledgment data selection');
  }

  /** Verify the recorded order operand before replacing its literal with the current order. */
  async set_order_number(order_number: string) {
    if (!/^\d+$/.test(order_number)) throw new Error('A sales order number is required for acknowledgment data selection.');
    // The recorded first criterion is the document/order number. Do not apply an
    // order literal to a different field if someone changes the batch version.
    await expect(this.form.frame.locator(print_ack_locators.left_operand).locator('option:checked'))
      .toContainText(/Document.*\(DOCO\)/);
    await expect(this.form.frame.locator(print_ack_locators.comparison)).toHaveValue('0');
    const operand = this.form.frame.locator(print_ack_locators.order_literal);
    await this.form.act(() => operand.selectOption('Literal'));
    const literal = this.form.frame.locator(print_ack_locators.literal_field);
    await this.loading.wait_for_ready(literal, 'Wait for order-number literal entry', this.form.frame);
    await this.form.act(() => literal.fill(order_number));
    await expect(literal).toHaveValue(order_number);
    // Literal entry is a client-side dialog; it does not use the form-action POST endpoint.
    await this.messages.action_and_continue(() => this.form.click_button('OK (Ctrl+Alt+O)'),
      async () => !(await literal.isVisible()), 'save acknowledgment order literal');
    await expect(literal).toBeHidden({ timeout: 60_000 });
    await expect(operand, 'Verify the acknowledgment uses only the current sales order').toHaveValue(order_number);
    this.selected_order = order_number;
    console.info(`[Print ACK] Data selection set to order ${order_number}.`);
    await this.messages.action_and_continue(() => this.form.click_button('OK (Ctrl+Alt+O)'),
      () => this.form.is_field_visible('Printer Name'), 'prepare acknowledgment output');
    await expect(operand).toBeHidden({ timeout: 60_000 });
    await this.form.verify_field_visible('Printer Name');
    await expect.poll(() => this.form.read_form_title(), { timeout: 60_000 }).toBe('Printer Selection');
    await this.messages.abort_on_errors('prepare acknowledgment output');
  }

  /** Submit through checked destinations; the result acknowledges submission, not background completion. */
  async submit(): Promise<PrintAckResult> {
    if (!this.selected_order) throw new Error('Set the sales order literal before submitting its acknowledgment.');
    if (this.submitted) throw new Error('The acknowledgment has already been submitted by this process.');
    await this.form.verify_field_visible('Printer Name');
    // Confirm only reported warnings; stop as soon as Batch Versions returns.
    await this.messages.action_and_continue(() => this.form.click_button('OK (Ctrl+Alt+O)'),
      () => this.program_field().isVisible(), 'submit acknowledgment');
    await this.loading.wait_for_ready(this.program_field(), 'Wait for Batch Versions after acknowledgment submission', this.form.frame);
    await this.messages.abort_on_errors('submit acknowledgment');
    const { program, version } = otc48_config.print_ack;
    this.submitted = { order_number: this.selected_order, program, version };
    console.info(`[Print ACK] Submitted ${program} / ${version} for order ${this.selected_order}.`);
    return this.submitted;
  }

  verify_submitted(order_number: string) {
    expect(this.submitted?.order_number, 'Acknowledgment must be submitted for the current sales order').toBe(order_number);
  }

  async close() {
    await this.form.close_application(this.program_field());
    console.info('[Main Session] Batch Versions closed using Close.');
  }
}
