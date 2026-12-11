import { expect, type Page } from '@playwright/test';
import { otc48Config, type LoadBuildInput } from '../../../config/OTC/48.config';
import { JdeForm } from '../../../common/form';
import { FastpathPage } from '../../../utils/Fastpath';
import { LoadingPage } from '../../../utils/Loading';
import { JdeMessageProcessor } from '../../../utils/jdeMessages';

export interface LoadBuildResult {
  orderNumber: string;
  loadNumber: string;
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

  async build(orderNumber: string, data: LoadBuildInput): Promise<LoadBuildResult> {
    if (!/^\d+$/.test(orderNumber)) throw new Error('A sales order number is required for Load Build.');
    const { application, version } = otc48Config.loadBuild;
    const orderFilter = this.form.frame.getByRole('textbox', { name: 'OrderNumber', exact: true });
    await new FastpathPage(this.page).navigateTo(`${application} ${version}`, orderFilter);
    await this.form.act(() => orderFilter.fill(orderNumber));
    await this.messages.checkAction(() => this.form.submitButton('Find (Ctrl+Alt+I)'), 'find shipment for Load Build');

    const selector = await this.selectShipmentRow(orderNumber);
    await this.form.act(() => selector.click({ button: 'right' }));
    await expect(selector, 'Shipment remains checked when opening its row menu').toBeChecked();
    // Recorded JDE submenu trigger; isolate it here because it is screen-specific.
    await this.form.act(() => this.form.frame.locator('#HE0_142hc_Row_Exit-HE0_170-Show').click());
    const formMenu = this.form.frame.locator('a').filter({ hasText: /^Form$/ });
    await this.messages.checkAction(
      () => this.form.act(() => this.form.frame.getByText('Select Shipment', { exact: true }).click()),
      'select shipment');
    await this.loading.waitForReady(formMenu, 'Wait for selected-shipment form', this.form.frame);
    await this.messages.abortOnErrors('select shipment');
    await this.form.act(() => formMenu.click());
    await this.openLoadHeader();
    await this.enterLoadHeader(data);

    await this.messages.submitAndContinue('OK (Ctrl+Alt+O)',
      async () => await this.form.readFormTitle() === 'Load Detail - Shipments', 'create load header');
    const loadNumber = await this.assignLoadShipments();
    await this.form.clickButton('Close (Ctrl+Alt+L)');
    await this.loading.waitForReady(orderFilter, 'Return to shipment inquiry after Load Build', this.form.frame);
    await this.messages.abortOnErrors('close Load Build');
    await this.form.closeApplication(orderFilter);
    console.info(`[Load Build] Assigned order ${orderNumber} to load ${loadNumber}; closed both forms in the main session.`);
    return { orderNumber, loadNumber };
  }

  async enterLoadHeader(data: LoadBuildInput) {
    await this.form.fillField('Vehicle Type', data.vehicleType);
    await this.form.fillField('Mode of Trn', data.modeOfTransport);
    await this.form.fillField('Carrier Number', data.carrierNumber);
    await this.form.verifyFieldValue('Vehicle Type', data.vehicleType);
    await this.form.verifyFieldValue('Mode of Trn', data.modeOfTransport);
    await this.form.verifyFieldValue('Carrier Number', data.carrierNumber);
  }

  async assignLoadShipments(): Promise<string> {
    const loadNumber = await this.selectLoadShipments();
    console.info(`[Load Build] Shipment selection verified for load ${loadNumber}; clicking OK.`);
    await this.messages.submitAndContinue('OK (Ctrl+Alt+O)',
      async () => await this.form.readFormTitle() === 'Work with Loads', 'assign shipments to load');
    console.info(`[Load Build] Load ${loadNumber} submitted; returned to Work with Loads.`);
    return loadNumber;
  }

  /** Load detail row selectors can be unnamed until a row is activated. */
  async selectLoadShipments(): Promise<string> {
    await expect.poll(() => this.form.readFormTitle(), {
      timeout: 60_000, message: 'Wait for Load Detail - Shipments',
    }).toBe('Load Detail - Shipments');
    await this.form.waitForIdle();
    const loadNumber = await this.form.readField('Load Number');
    if (!/^\d+$/.test(loadNumber)) throw new Error('JDE did not display a valid Load Number before shipment assignment.');
    // The new recording leaves the active grid editor by focusing Load Number.
    await this.form.act(() => this.form.frame.getByRole('textbox', { name: 'Load Number', exact: true }).click());
    console.info(`[Load Build] Captured load ${loadNumber}; selecting its shipment records.`);

    const header = this.form.frame.locator('td.JSGridHeaderCell')
      .filter({ hasText: /^\s*Ship\s*To\s*Name\s*$/ });
    await expect(header, 'Find the load shipment Ship To Name column').toHaveCount(1, { timeout: 60_000 });
    const headerRowId = await header.locator('..').getAttribute('id');
    const gridId = headerRowId?.match(/^hdrRow([\w.-]+)$/)?.[1];
    if (!gridId) {
      throw new Error('Cannot identify the load shipment grid.');
    }
    // Live diagnostics show editable data cells with empty textContent. JDE's
    // grs<gridId> inputs identify fetched records independently of their editors.
    const recordSelectors = this.form.frame.locator(`input[type="checkbox"][name="grs${gridId}"]`);
    try {
      await expect(recordSelectors.first(), 'Load must have at least one shipment to assign')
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
            id: input.id, name: input.getAttribute('name'), ariaLabel: input.getAttribute('aria-label'),
          })),
        }))).catch(() => []);
      console.error(`[Load Build] Shipment grid structure for load ${loadNumber}: ${JSON.stringify(structure)}`);
      throw error;
    }
    // JDE can change the accessible label after checking Select All. Its observed
    // ID remains selectAll<gridId>, so verification must not reuse the old name.
    const selectAll = this.form.frame.locator(`input[type="checkbox"][id="selectAll${gridId}"]`);
    await this.form.act(() => selectAll.check());
    await expect(selectAll).toBeChecked();
    await expect.poll(async () => {
      const count = await recordSelectors.count();
      if (!count) return false;
      for (const checkbox of await recordSelectors.all()) if (!(await checkbox.isChecked())) return false;
      return true;
    }, { timeout: 15_000, message: 'Verify every load shipment is checked' }).toBe(true);
    return loadNumber;
  }

  async openLoadHeader() {
    await this.messages.actionAndContinue(
      () => this.form.act(() => this.form.frame.getByText('Load Build', { exact: true }).click()),
      async () => await this.form.readFormTitle() === 'Work with Loads', 'open Load Build');
    // Add also exists on Work with Shipments. Wait for the destination title
    // before resolving that shared button against the newly loaded form.
    await expect.poll(() => this.form.readFormTitle(), {
      timeout: 60_000, message: 'Wait for Work with Loads before clicking Add',
    }).toBe('Work with Loads');
    await this.form.waitForIdle();
    await this.messages.abortOnErrors('open Load Build');
    console.info('[Load Build] Work with Loads is ready; opening the load header.');
    await this.messages.submitAndContinue('Add (Ctrl+Alt+A)',
      () => this.form.isFieldVisible('Vehicle Type'), 'add load header');
    await this.form.verifyFieldVisible('Vehicle Type');
    console.info('[Load Build] Load header is ready for Vehicle Type, Mode of Trn and Carrier Number.');
  }

  /** The order is an inquiry filter; returned rows are identified by Shipment Number. */
  async selectShipmentRow(orderNumber: string) {
    if (!/^\d+$/.test(orderNumber)) throw new Error('A sales order number is required to select a shipment.');
    const orderFilter = this.form.frame.getByRole('textbox', { name: 'OrderNumber', exact: true });
    await expect(orderFilter, 'Verify shipment inquiry is filtered to the current order')
      .toHaveValue(new RegExp(`^\\s*${orderNumber}\\.?\\s*$`));
    await this.form.waitForIdle();

    const header = this.form.frame.locator('td.JSGridHeaderCell')
      .filter({ hasText: /^\s*Shipment\s*Number\s*$/ });
    await expect(header, 'Find the Shipment Number column').toHaveCount(1, { timeout: 60_000 });
    const columnIndex = await header.getAttribute('colindex');
    const headerRowId = await header.locator('..').getAttribute('id');
    const gridId = headerRowId?.match(/^hdrRow([\w.-]+)$/)?.[1];
    if (!gridId || !columnIndex || !/^\d+$/.test(columnIndex)) {
      throw new Error('Cannot identify the shipment grid and Shipment Number column.');
    }
    // Numeric shipment cells exclude the header and the blank checkbox/totals row.
    const shipmentCell = this.form.frame.locator(`:scope > td[colindex="${columnIndex}"]`)
      .filter({ hasText: /^\s*\d+\s*$/ });
    const rows = this.form.frame.locator(`tr[id^="G${gridId}_R"]`).filter({ has: shipmentCell });
    await expect(rows, `Expected one shipment for order ${orderNumber}; multiple shipments require explicit selection`)
      .toHaveCount(1, { timeout: 60_000 });
    const shipmentNumber = (await rows.locator(`:scope > td[colindex="${columnIndex}"]`).innerText()).trim();
    await this.form.selectRow(rows, shipmentNumber);
    console.info(`[Load Build] Selected shipment ${shipmentNumber} returned for order ${orderNumber}.`);
    return rows.getByRole('checkbox');
  }
}
