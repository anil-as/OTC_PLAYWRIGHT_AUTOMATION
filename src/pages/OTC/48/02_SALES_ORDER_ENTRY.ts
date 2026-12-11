import { expect, type Page } from '@playwright/test';
import { otc48Config, type SalesOrderTestData } from '../../../config/OTC/48.config';
import { JdeForm } from '../../../common/form';
import { JdeGrid } from '../../../common/grid';
import { jdeLocators, salesOrderLocators } from '../../../common/locators';
import { FastpathPage } from '../../../utils/Fastpath';
import { calculatePromisedDeliveryDate } from '../../../utils/dates';
import { JdeMessageProcessor, isJdeNavigationInterruption, type JdeMessages } from '../../../utils/jdeMessages';
import type { LotRequirement } from '../../../utils/LotPreparation';

export interface SalesOrderResult {
  orderNumber: string;
  orderDate: string;
  promisedDeliveryDate: string;
  holdCodes: string[];
}

/**
 * P42101 order entry: Excel header -> header confirmation -> optional templates
 * -> calculated delivery date -> detail lines -> submit -> capture created order.
 * Core JDE forms, grids, locators and session live in common/; shared helpers live in utils/.
 */
export class SalesOrderEntryPage {
  private readonly form: JdeForm;
  private readonly grid: JdeGrid;
  private readonly messages: JdeMessageProcessor;
  private orderDate = '';
  private promisedDeliveryDate = '';
  private previousOrder = '';
  private applicationOpen = false;
  private nextHeaderOrder?: string;
  private readonly holds: SalesOrderHoldTracker;

  constructor(private readonly page: Page, onHoldIdentified?: (code: string) => Promise<void>, private readonly beforeLotEntry?: (requirement: LotRequirement) => Promise<void>, private readonly beforeOrderSubmit?: () => Promise<void>) {
    this.form = new JdeForm(page);
    this.grid = new JdeGrid(this.form.frame, salesOrderLocators.gridId);
    this.holds = new SalesOrderHoldTracker(this.form, onHoldIdentified);
    this.messages = new JdeMessageProcessor(this.form, messages => this.holds.capture(messages));
  }

  async enterSalesOrder(data: SalesOrderTestData, closeAfter = true) {
    const { application, version } = otc48Config.salesOrderEntry;
    if (this.applicationOpen) {
      if (!this.nextHeaderOrder) throw new Error('Sales Order Entry has an unfinished or unacknowledged order; stopped without reopening or submitting it again.');
      await this.prepareNextHeader(this.nextHeaderOrder);
      this.resetOrder();
      console.info(`[Sales Order Entry] Reusing Order Header Revisions for TestNo ${data.testNo}.`);
    } else {
      await this.open(application, version);
    }
    this.nextHeaderOrder = undefined;
    await this.enterHeader(data.header);
    await this.saveHeader();
    await this.calculateDeliveryDate();
    await this.enterDetails(data);
    await this.submitOrder();
    const result = await this.recordCreatedOrder(data.testNo);
    this.nextHeaderOrder = result.orderNumber;
    if (closeAfter) await this.close();
    return result;
  }

  async open(application: string, version: string) {
    if (this.applicationOpen) throw new Error('Sales Order Entry is already open; use the acknowledged next-order header instead of reopening the application.');
    this.resetOrder();
    await new FastpathPage(this.page).navigateTo(`${application} ${version}`,
      this.form.frame.getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true }));
    this.applicationOpen = true;
    await this.messages.actionAndContinue(() => this.form.clickButton('Add (Ctrl+Alt+A)'),
      () => this.form.isFieldVisible('HdrBusinessUnit'), 'open sales order header');
    // Wait for a field unique to the new header, not similarly named inquiry filters.
    await this.form.verifyFieldVisible('HdrBusinessUnit');
  }

  private resetOrder() {
    this.holds.reset();
    this.orderDate = '';
    this.promisedDeliveryDate = '';
    this.previousOrder = '';
  }

  private async prepareNextHeader(savedOrder: string) {
    let failure: { error: unknown } | undefined;
    await expect.poll(async () => {
      try {
        await this.form.waitForIdle();
        await this.messages.abortOnErrors('prepare next sales order header');
        const titles = await this.form.frame.locator(jdeLocators.reportHeading)
          .filter({ visible: true }).allTextContents();
        if (!titles.some(title => /^Order Header Revisions$/i.test(title.replace(/[\s\u200B\uFEFF]+/g, ' ').trim()))) return false;
        const branch = this.form.formField('HdrBusinessUnit');
        const save = this.form.frame.getByRole('button', { name: 'Save and Continue', exact: true });
        if (!(await branch.isVisible()) || !(await branch.isEnabled()) || !(await save.isVisible()) || !(await save.isEnabled())) return false;
        const previous = this.form.formField('Previous Order Number');
        return await previous.isVisible() && (await previous.inputValue()).trim() === savedOrder;
      } catch (error) {
        if (isJdeNavigationInterruption(error)) return false;
        failure = { error };
        return true;
      }
    }, { timeout: 30_000, message: 'Wait for the saved order to leave a ready Order Header Revisions form; do not resubmit or reopen' }).toBe(true);
    if (failure) throw failure.error;
  }

  async enterHeader(header: SalesOrderTestData['header']) {
    await this.form.fillField('Long Address Number Sold To', header.soldTo);
    await this.form.fillField('Long Address Number Ship To', header.shipTo);
    await this.form.fillField('Customer PO', header.customerPO);
    await this.form.fillField('HdrBusinessUnit', header.branchPlant);
    // RequestedDate remains a header input; it is distinct from calculated promised delivery.
    await this.form.fillField('RequestedDate', header.requestedDate);
  }

  async saveHeader() {
    const isTemplateScreen = async () => {
      try {
        // JDE's form title can be a plain element rather than an accessible
        // heading. Read only visible titles, normalizing its nonbreaking spaces.
        const titles = await this.form.frame.locator(jdeLocators.reportHeading)
          .filter({ visible: true }).allTextContents();
        return titles.some(title => /^Work With Available Order Templates$/i.test(title.replace(/[\s\u200B\uFEFF]+/g, ' ').trim()))
          && await this.form.frame.getByRole('button', { name: 'Close (Ctrl+Alt+L)', exact: true }).isVisible();
      } catch (error) {
        if (isJdeNavigationInterruption(error)) return false;
        throw error;
      }
    };
    // Two buttons share this text. The keyboard-shortcut description selects the recorded one.
    const submit = this.form.frame.getByRole('button', {
      name: 'Submit and Enter New', description: 'Ctrl+Shift+N', exact: true,
    });
    // Match the visible destination rather than joining cached/hidden form titles.
    // Once the template screen arrives, finish the header wait and click Close.
    await this.messages.submitAndContinue('Save and Continue', async () =>
      await isTemplateScreen() || await submit.isVisible(), 'save order header');
    if (await isTemplateScreen()) {
      console.info('[Sales Order Entry] Template selector opened; closing it before detail entry.');
      // This customer can open a template selector; close it to continue manual entry.
      await this.messages.actionAndContinue(() => this.form.clickButton('Close (Ctrl+Alt+L)'),
        () => submit.isVisible(), 'close sales order templates');
    }
    await expect(submit).toBeVisible({ timeout: 60_000 });
  }

  async calculateDeliveryDate() {
    // Read JDE's actual order date after the header transition. All lines use the
    // same promised delivery date, even if Excel's requested date is different.
    this.orderDate = await this.form.readField('OrderDate');
    this.promisedDeliveryDate = calculatePromisedDeliveryDate(this.orderDate);
  }

  async enterDetails(data: SalesOrderTestData) {
    if (!this.promisedDeliveryDate) throw new Error('Calculate the promised delivery date before entering detail lines.');
    for (const [rowIndex, detail] of data.details.entries()) {
      // Excel LineNo defines ordering; rowIndex is the zero-based physical grid row.
      await this.messages.abortOnErrors(`before detail line ${detail.lineNo}`);
      await this.grid.fillRow(rowIndex, [
        { column: salesOrderLocators.quantityOrdered, value: detail.quantityOrdered },
        { column: salesOrderLocators.unitOfMeasure, value: detail.unitOfMeasure },
        { column: salesOrderLocators.itemNumber, value: detail.itemNumber },
        // A blank UnitPrice leaves JDE's pricing default intact; zero is an explicit price.
        ...(detail.unitPrice === undefined ? [] : [{ column: salesOrderLocators.unitPrice, value: detail.unitPrice }]),
        { column: salesOrderLocators.location, value: detail.location },
      ]);
      // Enter all preceding fields while inventory preparation runs in parallel.
      await this.beforeLotEntry?.({
        itemNumber: detail.itemNumber, branchPlant: data.header.branchPlant, location: detail.location,
        lotNumber: detail.lotNumber, unitOfMeasure: detail.unitOfMeasure, quantityRequired: detail.quantityOrdered,
      });
      await this.grid.fillRow(rowIndex, [
        { column: salesOrderLocators.lotNumber, value: detail.lotNumber },
        { column: salesOrderLocators.promisedDeliveryDate, value: this.promisedDeliveryDate },
      ]);
      await this.form.waitForIdle();
      await this.messages.abortOnErrors(`after detail line ${detail.lineNo}`);
    }
  }

  async submitOrder() {
    await this.beforeOrderSubmit?.();
    // Move focus out of the last cell so its exit validation runs before submission.
    await this.form.act(() => this.form.frame.getByRole('textbox', { name: 'OrderDate', exact: true }).click());
    this.previousOrder = await this.form.isFieldVisible('Previous Order Number')
      ? await this.form.readField('Previous Order Number') : '';
    // A changed, non-empty previous-order value proves a new order was accepted.
    // The field merely existing is not enough, because it also exists before save.
    await this.messages.submitAndContinue('Submit and Enter New', async () => {
      if (!(await this.form.isFieldVisible('Previous Order Number'))) return false;
      // This is a polling probe: avoid repeating all loading/visibility waits.
      const orderNumber = (await this.form.formField('Previous Order Number').inputValue()).trim();
      return orderNumber !== '' && orderNumber !== this.previousOrder;
    }, 'submit sales order', 'Ctrl+Shift+N');
  }

  async verifyOrderCreated() {
    const orderNumber = await this.form.readField('Previous Order Number');
    expect(orderNumber).not.toBe('');
    expect(orderNumber).not.toBe(this.previousOrder);
  }

  async recordCreatedOrder(testNo: string): Promise<SalesOrderResult> {
    await this.verifyOrderCreated();
    this.holds.verifyCaptured();
    const orderNumber = await this.form.readField('Previous Order Number');
    const { orderDate, promisedDeliveryDate } = this;
    console.info(`[Sales Order Entry] TestNo ${testNo}: created order ${orderNumber}; OrderDate ${orderDate}; Promised Delivery Date ${promisedDeliveryDate} (14 calendar days).`);
    const holdCodes = this.holds.codes;
    if (holdCodes.length) console.info(`[Sales Order Entry] Order ${orderNumber}: captured Hold Codes ${holdCodes.join(', ')}.`);
    return { orderNumber, orderDate, promisedDeliveryDate, holdCodes };
  }

  async close() {
    // Cancel the next blank entry opened by "Submit and Enter New", then close the application.
    if (this.nextHeaderOrder) await this.prepareNextHeader(this.nextHeaderOrder);
    const add = this.form.frame.getByRole('button', { name: 'Add (Ctrl+Alt+A)', exact: true });
    await this.messages.actionAndContinue(() => this.form.clickButton('Cancel'),
      () => add.isVisible(), 'cancel the next blank sales order');
    await this.form.closeApplication(add);
    this.applicationOpen = false;
    this.nextHeaderOrder = undefined;
  }
}

/** Retain hold codes before warning confirmations replace the order-entry form. */
class SalesOrderHoldTracker {
  private readonly capturedCodes = new Set<string>();
  private holdWarningSeen = false;

  constructor(
    private readonly form: JdeForm,
    private readonly onHoldIdentified?: (code: string) => Promise<void>,
  ) {}

  get codes(): string[] {
    return [...this.capturedCodes];
  }

  reset() {
    this.capturedCodes.clear();
    this.holdWarningSeen = false;
  }

  verifyCaptured() {
    if (this.holdWarningSeen && this.capturedCodes.size === 0) {
      throw new Error('JDE reported an order hold, but no Hold Code was captured. Hold release cannot be skipped.');
    }
  }

  async capture(messages: JdeMessages) {
    if (messages.errors > 0) return;
    // Covers "This order is on the following hold(s)" as well as other hold warnings.
    const holdWarning = messages.warnings > 0 && /\b(?:holds?|held)\b/i.test(messages.text);
    this.holdWarningSeen ||= holdWarning;

    const field = this.form.frame.getByRole('textbox', { name: 'Hold Code', exact: true });
    // The field is authoritative even when the warning is absent or worded differently.
    // After Submit and Enter New it can be blank; preserve codes from the saved order.
    // Read visibility and value together: the header can be replaced between
    // isVisible() and inputValue(), leaving inputValue waiting on a vanished field.
    const readCode = () => field.evaluateAll(elements => ({
      ready: document.readyState !== 'loading',
      code: elements.filter(element => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden';
      }).map(element => (element as HTMLInputElement).value.trim()),
    }));
    let snapshot: Awaited<ReturnType<typeof readCode>> | undefined;
    let readFailure: { error: unknown } | undefined;
    const capture = async () => {
      try {
        snapshot = await readCode();
        return snapshot.ready;
      } catch (error) {
        if (isJdeNavigationInterruption(error)) return false;
        readFailure = { error };
        return true;
      }
    };
    if (!(await capture())) {
      await expect.poll(capture, { timeout: 15_000, message: 'Read Hold Code after sales-form navigation' }).toBe(true);
    }
    if (readFailure) throw readFailure.error;
    if (!snapshot?.ready) throw new Error('Sales Hold Code snapshot remained unreadable.');
    if (snapshot.code.length > 1) throw new Error('Multiple visible Hold Code fields; cannot identify the order hold.');
    const code = snapshot.code[0] || '';
    if (!code) {
      if (holdWarning && this.capturedCodes.size === 0) {
        throw new Error('JDE reports that the order is on hold, but Hold Code is blank or unavailable. Hold release cannot be skipped.');
      }
      return;
    }
    if (this.capturedCodes.has(code)) return;
    // Queue the secondary lookup; the main session continues entering/submitting the order.
    await this.onHoldIdentified?.(code);
    this.capturedCodes.add(code);
    console.info(`[Sales Order Entry] Captured Hold Code ${code} for the later hold release process.`);
  }
}
