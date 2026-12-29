// File role: Implements JDE page interactions for the OTC48 process in 05_load_build.ts.

import { expect, type Page } from '@playwright/test';
import { otc48_config, type LoadBuildInput } from '../../../config/otc/48.config';
import { JdeForm } from '../../../common/form';
import { FastpathPage } from '../../../utils/fastpath';
import { LoadingPage } from '../../../utils/loading';
import { JdeMessageProcessor } from '../../../utils/jde_messages';

export interface LoadBuildResult {
  order_number: string;
  load_number: string;
}

/** Build a load for the current order, retaining the workflow's main session. */
export class LoadBuildPage {
  private readonly form: JdeForm;
  private readonly loading: LoadingPage;
  private readonly messages: JdeMessageProcessor;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.loading = new LoadingPage(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  /** Select the current order shipment, create its load and return the acknowledged load number. */
  async build(order_number: string, data: LoadBuildInput): Promise<LoadBuildResult> {
    if (!/^\d+$/.test(order_number)) throw new Error('A sales order number is required for Load Build.');
    const { application, version } = otc48_config.load_build;
    const order_filter = this.form.frame.getByRole('textbox', { name: 'OrderNumber', exact: true });
    await new FastpathPage(this.page).navigate_to(`${application} ${version}`, order_filter);
    await this.form.act(() => order_filter.fill(order_number));
    await this.messages.check_action(() => this.form.submit_button('Find (Ctrl+Alt+I)'), 'find shipment for Load Build');

    const selector = await this.select_shipment_row(order_number);
    await this.form.act(() => selector.click({ button: 'right' }));
    await expect(selector, 'Shipment remains checked when opening its row menu').toBeChecked();
    // Recorded JDE submenu trigger; isolate it here because it is screen-specific.
    await this.form.act(() => this.form.frame.locator('#HE0_142hc_Row_Exit-HE0_170-Show').click());
    const form_menu = this.form.frame.locator('a').filter({ hasText: /^Form$/ });
    await this.messages.check_action(
      () => this.form.act(() => this.form.frame.getByText('Select Shipment', { exact: true }).click()),
      'select shipment');
    await this.loading.wait_for_ready(form_menu, 'Wait for selected-shipment form', this.form.frame);
    await this.messages.abort_on_errors('select shipment');
    await this.form.act(() => form_menu.click());
    await this.open_load_header();
    await this.enter_load_header(data);

    await this.messages.submit_and_continue('OK (Ctrl+Alt+O)',
      async () => await this.form.read_form_title() === 'Load Detail - Shipments', 'create load header');
    const load_number = await this.assign_load_shipments();
    await this.form.click_button('Close (Ctrl+Alt+L)');
    await this.loading.wait_for_ready(order_filter, 'Return to shipment inquiry after Load Build', this.form.frame);
    await this.messages.abort_on_errors('close Load Build');
    await this.form.close_application(order_filter);
    console.info(`[Load Build] Assigned order ${order_number} to load ${load_number}; closed both forms in the main session.`);
    return { order_number: order_number, load_number: load_number };
  }

  /** Fill and verify vehicle, transport and carrier fields before saving the load header. */
  async enter_load_header(data: LoadBuildInput) {
    await this.form.fill_field('Vehicle Type', data.vehicle_type);
    await this.form.fill_field('Mode of Trn', data.mode_of_transport);
    await this.form.fill_field('Carrier Number', data.carrier_number);
    await this.form.verify_field_value('Vehicle Type', data.vehicle_type);
    await this.form.verify_field_value('Mode of Trn', data.mode_of_transport);
    await this.form.verify_field_value('Carrier Number', data.carrier_number);
  }

  /** Save selected shipment lines once and require the Work with Loads destination. */
  async assign_load_shipments(): Promise<string> {
    const load_number = await this.select_load_shipments();
    console.info(`[Load Build] Shipment selection verified for load ${load_number}; clicking OK.`);
    await this.messages.submit_and_continue('OK (Ctrl+Alt+O)',
      async () => await this.form.read_form_title() === 'Work with Loads', 'assign shipments to load');
    console.info(`[Load Build] Load ${load_number} submitted; returned to Work with Loads.`);
    return load_number;
  }

  /** Load detail row selectors can be unnamed until a row is activated. */
  async select_load_shipments(): Promise<string> {
    await expect.poll(() => this.form.read_form_title(), {
      timeout: 60_000, message: 'Wait for Load Detail - Shipments',
    }).toBe('Load Detail - Shipments');
    await this.form.wait_for_idle();
    const load_number = await this.form.read_field('Load Number');
    if (!/^\d+$/.test(load_number)) throw new Error('JDE did not display a valid Load Number before shipment assignment.');
    // The new recording leaves the active grid editor by focusing Load Number.
    await this.form.act(() => this.form.frame.getByRole('textbox', { name: 'Load Number', exact: true }).click());
    console.info(`[Load Build] Captured load ${load_number}; selecting its shipment records.`);

    const header = this.form.frame.locator('td.JSGridHeaderCell')
      .filter({ hasText: /^\s*Ship\s*To\s*Name\s*$/ });
    await expect(header, 'Find the load shipment Ship To Name column').toHaveCount(1, { timeout: 60_000 });
    const header_row_id = await header.locator('..').getAttribute('id');
    const grid_id = header_row_id?.match(/^hdrRow([\w.-]+)$/)?.[1];
    if (!grid_id) {
      throw new Error('Cannot identify the load shipment grid.');
    }
    // Live diagnostics show editable data cells with empty textContent. JDE's
    // grs<gridId> inputs identify fetched records independently of their editors.
    const record_selectors = this.form.frame.locator(`input[type="checkbox"][name="grs${grid_id}"]`);
    try {
      await expect(record_selectors.first(), 'Load must have at least one shipment to assign')
        .toBeVisible({ timeout: 30_000 });
    } catch (error) {
      // Capture structural evidence from this load detail form without guessing
      // another selector if the installed JDE grid uses a different row contract.
      const structure = await this.form.frame.locator('tr').evaluateAll(rows => rows
        .filter(row => row.querySelector('input[type="checkbox"]') || row.id.startsWith('G'))
        .slice(-30).map(row => ({
          id: row.id,
          cells: Array.from(row.children).filter(cell => cell.tagName === 'TD').map(cell => ({
            id: cell.id, colindex: cell.getAttribute('colindex'),
            text: (cell.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
          })),
          checkboxes: Array.from(row.querySelectorAll('input[type="checkbox"]')).map(input => ({
            id: input.id, name: input.getAttribute('name'), aria_label: input.getAttribute('aria-label'),
          })),
        }))).catch(() => []);
      console.error(`[Load Build] Shipment grid structure for load ${load_number}: ${JSON.stringify(structure)}`);
      throw error;
    }
    // JDE can change the accessible label after checking Select All. Its observed
    // ID remains selectAll<gridId>, so verification must not reuse the old name.
    const select_all = this.form.frame.locator(`input[type="checkbox"][id="selectAll${grid_id}"]`);
    await this.form.act(() => select_all.check());
    await expect(select_all).toBeChecked();
    await expect.poll(async () => {
      const count = await record_selectors.count();
      if (!count) return false;
      for (const checkbox of await record_selectors.all()) if (!(await checkbox.isChecked())) return false;
      return true;
    }, { timeout: 15_000, message: 'Verify every load shipment is checked' }).toBe(true);
    return load_number;
  }

  async open_load_header() {
    await this.messages.action_and_continue(
      () => this.form.act(() => this.form.frame.getByText('Load Build', { exact: true }).click()),
      async () => await this.form.read_form_title() === 'Work with Loads', 'open Load Build');
    // Add also exists on Work with Shipments. Wait for the destination title
    // before resolving that shared button against the newly loaded form.
    await expect.poll(() => this.form.read_form_title(), {
      timeout: 60_000, message: 'Wait for Work with Loads before clicking Add',
    }).toBe('Work with Loads');
    await this.form.wait_for_idle();
    await this.messages.abort_on_errors('open Load Build');
    console.info('[Load Build] Work with Loads is ready; opening the load header.');
    await this.messages.submit_and_continue('Add (Ctrl+Alt+A)',
      () => this.form.is_field_visible('Vehicle Type'), 'add load header');
    await this.form.verify_field_visible('Vehicle Type');
    console.info('[Load Build] Load header is ready for Vehicle Type, Mode of Trn and Carrier Number.');
  }

  /** The order is an inquiry filter; returned rows are identified by Shipment Number. */
  async select_shipment_row(order_number: string) {
    if (!/^\d+$/.test(order_number)) throw new Error('A sales order number is required to select a shipment.');
    const order_filter = this.form.frame.getByRole('textbox', { name: 'OrderNumber', exact: true });
    await expect(order_filter, 'Verify shipment inquiry is filtered to the current order')
      .toHaveValue(new RegExp(`^\\s*${order_number}\\.?\\s*$`));
    await this.form.wait_for_idle();

    const header = this.form.frame.locator('td.JSGridHeaderCell')
      .filter({ hasText: /^\s*Shipment\s*Number\s*$/ });
    await expect(header, 'Find the Shipment Number column').toHaveCount(1, { timeout: 60_000 });
    const column_index = await header.getAttribute('colindex');
    const header_row_id = await header.locator('..').getAttribute('id');
    const grid_id = header_row_id?.match(/^hdrRow([\w.-]+)$/)?.[1];
    if (!grid_id || !column_index || !/^\d+$/.test(column_index)) {
      throw new Error('Cannot identify the shipment grid and Shipment Number column.');
    }
    // Numeric shipment cells exclude the header and the blank checkbox/totals row.
    const shipment_cell = this.form.frame.locator(`:scope > td[colindex="${column_index}"]`)
      .filter({ hasText: /^\s*\d+\s*$/ });
    const rows = this.form.frame.locator(`tr[id^="G${grid_id}_R"]`).filter({ has: shipment_cell });
    await expect(rows, `Expected one shipment for order ${order_number}; multiple shipments require explicit selection`)
      .toHaveCount(1, { timeout: 60_000 });
    const shipment_number = (await rows.locator(`:scope > td[colindex="${column_index}"]`).innerText()).trim();
    await this.form.select_row(rows, shipment_number);
    console.info(`[Load Build] Selected shipment ${shipment_number} returned for order ${order_number}.`);
    return rows.getByRole('checkbox');
  }
}
