import { expect, type Page } from '@playwright/test';
import { otc48Config, type SalesOrderTestData } from '../../../config/OTC/48.config';
import { JdeForm } from '../../../jde/form';
import { JdeGrid } from '../../../jde/grid';
import { salesOrderLocators } from '../../../jde/locators';
import { FastpathPage } from '../../common/Fastpath';
import { calculatePromisedDeliveryDate } from '../../../processing/dates';
import { JdeMessageProcessor } from '../../../processing/jdeMessages';

/**
 * P42101 order entry: Excel header -> header confirmation -> optional templates
 * -> calculated delivery date -> detail lines -> submit -> capture created order.
 * Common controls live in jde/; date/message business processing lives in processing/.
 */
export class SalesOrderEntryPage {
  private readonly form: JdeForm;
  private readonly grid: JdeGrid;
  private readonly messages: JdeMessageProcessor;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.grid = new JdeGrid(this.form.frame, salesOrderLocators.gridId);
    this.messages = new JdeMessageProcessor(this.form);
  }

  async enterSalesOrder(data: SalesOrderTestData) {
    const { header, details } = data;
    const { application, version } = otc48Config.salesOrderEntry;
    await new FastpathPage(this.page).navigateTo(`${application} ${version}`);
    await this.form.clickButton('Add (Ctrl+Alt+A)');
    // Wait for a field unique to the new header, not similarly named inquiry filters.
    await this.form.verifyFieldVisible('HdrBusinessUnit');
    await this.form.fillField('Long Address Number Sold To', header.soldTo);
    await this.form.fillField('Long Address Number Ship To', header.shipTo);
    await this.form.fillField('Customer PO', header.customerPO);
    await this.form.fillField('HdrBusinessUnit', header.branchPlant);
    // RequestedDate remains a header input; it is distinct from calculated promised delivery.
    await this.form.fillField('RequestedDate', header.requestedDate);

    const templates = this.form.frame.getByRole('heading', { name: /Work\s+With\s+Available\s+Order\s+Templates/i });
    // Two buttons share this text. The keyboard-shortcut description selects the recorded one.
    const submit = this.form.frame.getByRole('button', {
      name: 'Submit and Enter New', description: 'Ctrl+Shift+N', exact: true,
    });
    await this.messages.submitAndContinue('Save and Continue', async () =>
      await templates.isVisible() || await submit.isVisible(), 'save order header');
    if (await templates.isVisible()) {
      // This customer can open a template selector; close it to continue manual entry.
      await this.form.clickButton('Close (Ctrl+Alt+L)');
    }
    await expect(submit).toBeVisible({ timeout: 60_000 });

    // Read JDE's actual order date after the header transition. All lines use the
    // same promised delivery date, even if Excel's requested date is different.
    const orderDate = await this.form.readField('OrderDate');
    const promisedDeliveryDate = calculatePromisedDeliveryDate(orderDate);
    console.info(`[Sales Order Entry] TestNo ${data.testNo}: OrderDate ${orderDate}; Promised Delivery Date ${promisedDeliveryDate} (14 calendar days).`);
    for (const [rowIndex, detail] of details.entries()) {
      // Excel LineNo defines ordering; rowIndex is the zero-based physical grid row.
      await this.messages.abortOnErrors(`before detail line ${detail.lineNo}`);
      await this.grid.fillRow(rowIndex, [
        { column: salesOrderLocators.quantityOrdered, value: detail.quantityOrdered },
        { column: salesOrderLocators.unitOfMeasure, value: detail.unitOfMeasure },
        { column: salesOrderLocators.itemNumber, value: detail.itemNumber },
        // A blank UnitPrice leaves JDE's pricing default intact; zero is an explicit price.
        ...(detail.unitPrice === undefined ? [] : [{ column: salesOrderLocators.unitPrice, value: detail.unitPrice }]),
        { column: salesOrderLocators.promisedDeliveryDate, value: promisedDeliveryDate },
      ]);
      await this.form.waitForIdle();
      await this.messages.abortOnErrors(`after detail line ${detail.lineNo}`);
    }
    // Move focus out of the last cell so its exit validation runs before submission.
    await this.form.frame.getByRole('textbox', { name: 'OrderDate', exact: true }).click();
    const previousOrder = await this.form.isFieldVisible('Previous Order Number')
      ? await this.form.readField('Previous Order Number') : '';
    // A changed, non-empty previous-order value proves a new order was accepted.
    // The field merely existing is not enough, because it also exists before save.
    await this.messages.submitAndContinue('Submit and Enter New', async () => {
      if (!(await this.form.isFieldVisible('Previous Order Number'))) return false;
      const orderNumber = await this.form.readField('Previous Order Number');
      return orderNumber !== '' && orderNumber !== previousOrder;
    }, 'submit sales order', 'Ctrl+Shift+N');
    const orderNumber = await this.form.readField('Previous Order Number');
    console.info(`[Sales Order Entry] TestNo ${data.testNo}: created order ${orderNumber}.`);
    // Cancel the next blank entry opened by "Submit and Enter New", then close the application.
    await this.form.clickButton('Cancel');
    await this.form.clickButton('Close (Ctrl+Alt+L)');
    return { orderNumber, orderDate, promisedDeliveryDate };
  }
}
