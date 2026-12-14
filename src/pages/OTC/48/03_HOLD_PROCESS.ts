import { expect, type BrowserContext, type Page } from '@playwright/test';
import { otc48Config, type SalesOrderTestData } from '../../../config/OTC/48.config';
import { JdeForm } from '../../../common/form';
import { JdeGrid } from '../../../common/grid';
import { holdReleaseLocators, jdeLocators } from '../../../common/locators';
import { JdeSession, ThirdSession } from '../../../common/session';
import { FastpathPage } from '../../../utils/Fastpath';
import { JdeMessageProcessor, isJdeNavigationInterruption } from '../../../utils/jdeMessages';
import { LoadingPage } from '../../../utils/Loading';
import { LotPreparation, lotRequirements, lotRequirementKey, type LotRequirement, type LotPreparationResult } from '../../../utils/LotPreparation';
import { LotAvailabilityCheck } from '../../../utils/LotAvailability';
import { InventoryAdjustment } from '../../../utils/InventoryAdjustment';
import { LotHoldRemoval } from '../../../utils/LotHoldRemoval';
import type { SalesOrderResult } from './02_SALES_ORDER_ENTRY';

/** P42090 reads hold passwords in the secondary session for the release handoff. */
class HoldPasswordPage {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  private applicationOpen = false;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  async prepare() {
    await new FastpathPage(this.page).navigateTo(otc48Config.holdProcess.passwordLookup.application,
      this.form.frame.getByRole('textbox', { name: 'Hold Code', exact: true })
        .and(this.form.frame.locator('input:not([name^="qbe"])')));
    await this.verifyReady();
    this.applicationOpen = true;
  }

  async verifyReady() {
    await this.form.verifyFieldVisible('Hold Code');
    await this.form.verifyFieldVisible('Branch/Plant');
    await this.form.waitForIdle();
  }

  private async step<T>(name: string, action: () => Promise<T>): Promise<T> {
    const started = Date.now();
    console.info(`[Secondary Session] ${name}: starting.`);
    try {
      const result = await action();
      console.info(`[Secondary Session] ${name}: completed in ${Date.now() - started}ms.`);
      return result;
    } catch (error) {
      console.error(`[Secondary Session] ${name}: failed after ${Date.now() - started}ms.`);
      throw error;
    }
  }

  async findPassword(holdCode: string, branchPlant: string): Promise<string> {
    if (!holdCode.trim() || !branchPlant.trim()) throw new Error('Hold Code and Branch/Plant are required for password lookup.');
    if (!this.applicationOpen) await this.prepare();
    console.info(`[Secondary Session] Filtering hold ${holdCode}, branch ${branchPlant}.`);
    await this.step('Fill and validate hold filters', async () => {
      await this.form.fillField('Hold Code', holdCode);
      await this.form.fillField('Branch/Plant', branchPlant);
      await this.form.verifyFieldValue('Hold Code', holdCode);
      await this.form.verifyFieldValue('Branch/Plant', branchPlant);
    });
    await this.step('Find hold records', async () => {
      await this.messages.checkAction(() => this.form.submitButton('Find (Ctrl+Alt+I)'), 'find hold password');
    });

    // Checkbox names can be empty until the row is focused. Match the populated
    // record's own cells instead of requiring an accessible name such as "Row:".
    const row = this.form.rowsMatchingCells([holdCode, branchPlant]);
    await this.step(`Wait for record ${holdCode} / ${branchPlant}`, async () => {
      try {
        await expect(row, `Wait for one hold record for ${holdCode}, branch ${branchPlant}`)
          .toHaveCount(1, { timeout: 60_000 });
      } catch (error) {
        // Diagnose the inquiry controls only; never print the password field or its value.
        const controls = await this.form.frame.getByRole('checkbox').evaluateAll(elements => elements.map(element => ({
          id: element.id,
          name: element.getAttribute('name'),
          ariaLabel: element.getAttribute('aria-label'),
          title: element.getAttribute('title'),
        }))).catch(() => []);
        const matches = await row.count().catch(() => -1);
        console.error(`[Secondary Session] Record lookup diagnostics: ${JSON.stringify({ matchingRows: matches, checkboxes: controls })}`);
        throw error;
      }
    });
    await this.step('Activate and check the matching hold row', () => this.form.selectRow(row, holdCode));
    console.info(`[Secondary Session] Hold record selected for ${holdCode}; opening password.`);
    await this.step('Open the selected hold', async () => {
      await this.messages.submitAndContinue('Select (Ctrl+Alt+S)',
        () => this.form.isFieldVisible('Password'), 'open hold password');
    });
    const password = await this.step('Read the password field', () => this.form.readField('Password'));
    if (!password || /^[*•●]+$/.test(password)) {
      throw new Error(`The password for hold ${holdCode} in branch ${branchPlant} is blank or masked.`);
    }
    await this.step('Return to the hold inquiry', async () => {
      await this.form.clickButton('Cancel (Ctrl+Alt+L)');
      await this.form.verifyFieldVisible('Hold Code');
    });
    console.info(`[Hold Password] Password retrieved for hold ${holdCode} in branch ${branchPlant}.`);
    return password;
  }

  async close() {
    if (!this.applicationOpen) return;
    await this.step('Close hold-password application', () => this.form.closeApplication(
      this.form.frame.getByRole('textbox', { name: 'Hold Code', exact: true })
        .and(this.form.frame.locator('input:not([name^="qbe"])'))));
    this.applicationOpen = false;
  }
}

/** P43070 releases the created order in its assigned browser session. */
export class HoldReleasePage {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  private applicationOpen = false;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page);
    this.messages = new JdeMessageProcessor(this.form);
  }

  private heldRow(orderNumber: string, holdCode: string) {
    return this.form.rowsMatchingCells([orderNumber, holdCode]);
  }

  private orderFilter() {
    return this.form.frame.getByRole('textbox', { name: 'Order Number', exact: true })
      .and(this.form.frame.locator(holdReleaseLocators.orderNumberFilter));
  }

  private async findOrder(orderNumber: string) {
    const filter = this.orderFilter();
    await new LoadingPage(this.page).waitForReady(filter, 'Wait for the held-order inquiry filter', this.form.frame);
    await this.form.act(() => filter.fill(orderNumber));
    await this.messages.checkAction(() => this.form.submitAction(() => filter.press('Enter')), 'find held order');
    await new JdeGrid(this.form.frame, holdReleaseLocators.gridId)
      .scrollToColumn(holdReleaseLocators.holdCodeColumn);
  }

  private async releaseDestination(orderNumber: string, holdCode: string) {
    // Capture both destinations together: JDE may replace inquiry between any
    // two awaited reads. Never wait on an inquiry field after it has disappeared.
    try {
      return await this.form.formField('Password').or(this.orderFilter())
        .or(this.heldRow(orderNumber, holdCode))
        .or(this.form.frame.locator(jdeLocators.reportHeading))
        .evaluateAll((elements, order) => {
          if (document.readyState === 'loading') return false;
          const visible = (element: Element) => element.getClientRects().length > 0
            && getComputedStyle(element).visibility !== 'hidden';
          const live = elements.filter(visible);
          const fields = live.filter(element => element.tagName === 'INPUT') as HTMLInputElement[];
          if (fields.some(field => !field.name.startsWith('qbe'))) return true;
          const inquiry = live.some(element => element.matches('#formHeading, #jdeFormTitle')
            && /^Work With Held Orders$/i.test((element.textContent || '').replace(/\s+/g, ' ').trim()));
          // A reused P43070 session can release directly without another password
          // dialog. The caller still refreshes Find and verifies absence afterwards.
          return inquiry && fields.some(field => field.name.startsWith('qbe') && field.value.trim() === order)
            && !live.some(element => element.tagName === 'TR');
        }, orderNumber);
    } catch (error) {
      if (isJdeNavigationInterruption(error)) return false; // Shared bounded poll retries only this read.
      throw error;
    }
  }

  private async isReservationRejection(error: unknown) {
    // Only a reported JDE rejection is recoverable, never HTTP/transport errors
    // or a missing response whose business outcome is unknown.
    if (!(error instanceof Error) || !/^\[JDE\].*: 1 error\(s\); aborting\./.test(error.message)) return false;
    const messages = await this.messages.read();
    const issue = messages.text.split('Issues (click each label for more information):')[1]
      ?.split('Please look for the highlighted fields')[0].replace(/\s+/g, ' ').trim();
    return messages.errors === 1 && messages.warnings === 0 && !!issue
      && /^Reserved by .+$/.test(issue)
      && /^Work With Held Orders$/i.test(await this.form.readFormTitle());
  }

  async release(orderNumber: string, holdCode: string, password: string, closeAfter = true) {
    if (!orderNumber.trim() || !holdCode.trim() || !password) {
      throw new Error('Order number, hold code and its retrieved password are required for release.');
    }
    const { application, version } = otc48Config.holdProcess.orderRelease;
    if (!this.applicationOpen) {
      await new FastpathPage(this.page).navigateTo(`${application} ${version}`, this.orderFilter());
      this.applicationOpen = true;
    }
    await this.findOrder(orderNumber);
    let reservationRefreshes = 0;
    for (;;) {
      const row = this.heldRow(orderNumber, holdCode);
      await expect(row, `Wait for one held row for order ${orderNumber}, hold ${holdCode}`)
        .toHaveCount(1, { timeout: 60_000 });
      await this.form.selectRow(row, holdCode);
      await this.form.act(() => this.form.frame.locator('a').filter({ hasText: /^Row$/ }).click());
      try {
        await this.messages.actionAndContinue(
          () => this.form.submitAction(() => this.form.frame.getByText('Release', { exact: true }).click(), 'open hold release'),
          () => this.releaseDestination(orderNumber, holdCode), 'open hold release');
        break;
      } catch (error) {
        if (!await this.isReservationRejection(error)) throw error;
        let rejection = error;
        for (;;) {
          if (reservationRefreshes >= 2) throw rejection;
          await expect(this.orderFilter(), 'Preserve the reserved order filter before Find').toHaveValue(orderNumber);
          console.info(`[Hold Release] Order ${orderNumber}: reservation; Find refresh ${++reservationRefreshes}/2.`);
          try {
            // Deliberately bypass only the pre-action issue check: this read-only
            // Find must be allowed to clear the already-identified reservation.
            await this.form.submitButton('Find (Ctrl+Alt+I)');
            await this.messages.abortOnErrors('refresh reserved held order');
            break;
          } catch (refreshError) {
            if (!await this.isReservationRejection(refreshError)) throw refreshError;
            rejection = refreshError;
          }
        }
      }
    }
    if (await this.form.isFieldVisible('Password')) {
      await this.form.fillField('Password', password);
      await this.messages.submitAndContinue('OK (Ctrl+Alt+O)', async () =>
        !(await this.form.isFieldVisible('Password')), 'release order hold');
    }

    // A closed password dialog alone is insufficient: refresh the held-order inquiry.
    await this.findOrder(orderNumber);
    await expect(this.heldRow(orderNumber, holdCode), 'Released hold must no longer appear in the held-order inquiry')
      .toHaveCount(0);
    console.info(`[Hold Release] Released hold ${holdCode} on order ${orderNumber}.`);
    if (closeAfter) await this.close();
  }

  async close() {
    if (!this.applicationOpen) return;
    await this.form.closeApplication(this.orderFilter());
    this.applicationOpen = false;
    console.info('[Hold Release] Hold-release application closed using Close.');
  }
}

/** Prepare inventory in session two, then share lot holds across sessions two and three. */
export class HoldProcess {
  private preparedLots: LotPreparationResult[] = [];
  private preparation?: Promise<{ error?: unknown }>;
  private thirdPreparation?: Promise<{ error?: unknown }>;
  private passwordPreparation?: Promise<{ error?: unknown }>;
  private secondaryContext?: BrowserContext;
  private thirdSession?: ThirdSession;
  private releaseSession?: ThirdSession;
  private releaseStartup?: Promise<void>;
  private releasePage?: HoldReleasePage;
  private passwordPage?: HoldPasswordPage;
  private readonly passwords = new Map<string, string>();
  private readonly released = new Set<string>();
  private readonly pendingPasswords = new Map<string, Promise<{ ok: true } | { ok: false; error: unknown }>>();
  private passwordQueue: Promise<void> = Promise.resolve();
  private closing = false;
  private readonly lotReadiness = new Map<string, { promise: Promise<void>; resolve: () => void; ready: boolean }>();

  constructor(private readonly mainPage: Page) {}

  async start(data: SalesOrderTestData | readonly SalesOrderTestData[], background = false) {
    if (this.secondaryContext) throw new Error('The secondary hold session is already started.');
    const requirements = lotRequirements(data); // Validate before logging in or changing inventory.
    this.lotReadiness.clear();
    for (const requirement of requirements) {
      let resolve!: () => void;
      const promise = new Promise<void>(done => { resolve = done; });
      this.lotReadiness.set(lotRequirementKey(requirement), { promise, resolve, ready: false });
    }
    this.preparedLots = [];
    const browser = this.mainPage.context().browser();
    if (!browser) throw new Error('A browser is required to create the secondary JDE session.');
    this.secondaryContext = await browser.newContext();
    // Manually created contexts do not inherit the test fixture's action deadline.
    this.secondaryContext.setDefaultTimeout(30_000);
    this.secondaryContext.setDefaultNavigationTimeout(60_000);
    this.closing = false;
    try {
      const secondaryPage = await this.secondaryContext.newPage();
      this.passwordPage = new HoldPasswordPage(secondaryPage);
      this.thirdSession = new ThirdSession();
      // Session three is temporary: start it only once the inquiry finds three new lots.
      // Main order header entry can run while the secondary session prepares stock.
      // Retain failures as results so a background rejection cannot be lost.
      const inventoryPreparation = (async () => {
        await new JdeSession(secondaryPage).login('secondary');
        if (this.closing) throw new Error('Workflow sessions closed during login.');
        const availability = new LotAvailabilityCheck(secondaryPage);
        const adjustment = new InventoryAdjustment(secondaryPage);
        let holdRemoval: LotHoldRemoval | undefined;
        const secondaryHoldRemoval = new LotHoldRemoval(secondaryPage, 'Secondary Session');
        const newLots = new Set<string>();
        try {
          this.preparedLots = await new LotPreparation({
            readOnHand: requirements => availability.readMany(requirements, (requirement, result) => {
              if (result.lotExists || this.closing) return;
              newLots.add(JSON.stringify([requirement.itemNumber.trim(), requirement.branchPlant.trim(), requirement.lotNumber.trim()]));
              if (newLots.size > 2 && !this.thirdPreparation) {
                console.info('[Lot Preparation] Three new lots found; starting temporary session three.');
                this.thirdPreparation = this.getThirdSession().start(browser).then(() => ({}), error => ({ error }));
              }
            }),
            addQuantities: async additions => {
              await availability.close();
              await adjustment.addMany(additions);
            },
            removeLotHolds: async (requirements, onRemoved) => {
              if (this.closing) throw new Error('Workflow sessions closed before lot hold removal.');
              const thirdReady = await this.thirdPreparation;
              if (thirdReady?.error !== undefined) throw thirdReady.error;
              if (this.closing) throw new Error('Workflow sessions closed during third-session preparation.');
              if (this.thirdPreparation) holdRemoval ??= new LotHoldRemoval(this.getThirdSession().getPage());
              // This callback runs only after all secondary inventory work has
              // finished. Password tasks remain gated on preparation, so session
              // two is free to take a disjoint share of a multi-lot batch.
              const unique = [...new Map(requirements.map(requirement => [
                JSON.stringify([requirement.itemNumber.trim(), requirement.branchPlant.trim(), requirement.lotNumber.trim()]), requirement,
              ])).values()];
              const thirdLots = this.thirdPreparation ? unique.filter((_, index) => index % 2 === 0) : [];
              const secondaryLots = this.thirdPreparation ? unique.filter((_, index) => index % 2 === 1) : unique;
              if (secondaryLots.length) await availability.close();
              console.info(`[Lot Holds] Session three: ${thirdLots.length} lot(s); idle session two: ${secondaryLots.length} lot(s).`);
              const batches = await Promise.allSettled([
                ...(thirdLots.length ? [(async () => {
                  try { await holdRemoval!.removeMany(thirdLots, onRemoved); }
                  finally { await this.getThirdSession().close(); }
                })()] : []),
                ...(secondaryLots.length ? [secondaryHoldRemoval.removeMany(secondaryLots, onRemoved)] : []),
              ]);
              // Wait for both browser sessions even when one fails. Never start a
              // password lookup while the other session still has a hold save active.
              const failed = batches.find(batch => batch.status === 'rejected');
              if (failed?.status === 'rejected') throw failed.reason;
            },
          }, result => {
            const readiness = this.lotReadiness.get(lotRequirementKey(result));
            if (readiness && !readiness.ready) {
              readiness.ready = true;
              readiness.resolve();
              console.info(`[Lot Preparation] Item ${result.itemNumber}, lot ${result.lotNumber}, location ${result.location} is ready for detail entry.`);
            }
          }).prepare(data);
          await availability.close();
          console.info('[Secondary Session] Lot stock is ready for all Excel items.');
        } finally {
          // Also release a session still logging in if inquiry, creation or a save fails.
          if (this.thirdPreparation) await this.getThirdSession().close();
        }
      })().then(() => ({}), error => ({ error }));
      this.preparation = inventoryPreparation;
      this.passwordPreparation = (async () => {
        await this.waitForPreparation();
        if (this.closing) throw new Error('Workflow sessions closed before password lookup.');
        await this.passwordPage!.prepare();
        console.info('[Secondary Session] Hold password lookup is ready.');
      })().then(() => ({}), error => ({ error }));
      // Return the main page as soon as its own login completes in background mode.
      await new JdeSession(this.mainPage).login();
      console.info('[Main Session] Logged in and ready for Sales Order Entry.');
      if (!background) await this.waitForPreparation();
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  async waitForPreparation() {
    if (!this.preparation) throw new Error('Start workflow sessions before waiting for lot preparation.');
    const result = await this.preparation;
    if (result.error !== undefined) throw result.error;
    const third = await this.thirdPreparation;
    if (third?.error !== undefined) throw third.error;
  }

  async waitForLot(requirement: LotRequirement) {
    const preparation = this.preparation;
    const readiness = this.lotReadiness.get(lotRequirementKey(requirement));
    if (!preparation || !readiness || this.closing) throw new Error(`Lot ${requirement.lotNumber} is not part of active inventory preparation.`);
    // A failed batch must release waiters for lots whose save never succeeded.
    await Promise.race([readiness.promise, preparation.then(result => {
      if (result.error !== undefined) throw result.error;
      if (!readiness.ready) throw new Error(`Lot ${requirement.lotNumber} preparation completed without a readiness acknowledgement.`);
    })]);
  }

  getLotPreparationResults(): readonly LotPreparationResult[] {
    return this.preparedLots.map(result => ({ ...result }));
  }

  getThirdSession(): ThirdSession {
    if (!this.thirdSession) throw new Error('Start all workflow sessions before using the third session.');
    return this.thirdSession;
  }

  async verifyReady() {
    await this.waitForPreparation();
    if (!this.secondaryContext || !this.passwordPage || this.secondaryContext === this.mainPage.context()) {
      throw new Error('Separate main and secondary JDE sessions must be started first.');
    }
    await new LoadingPage(this.mainPage).verifyDashboardLoaded();
    const passwordReady = await this.passwordPreparation;
    if (passwordReady && 'error' in passwordReady) throw passwordReady.error;
    await this.passwordPage.verifyReady();
    this.getThirdSession().verifyClosed();
  }

  queuePasswordLookup(holdCode: string, branchPlant: string): void {
    if (!this.passwordPage || this.closing) throw new Error('Start the secondary hold session before looking up a password.');
    if (!holdCode.trim() || !branchPlant.trim()) throw new Error('Hold Code and Branch/Plant are required for password lookup.');
    const key = JSON.stringify([branchPlant, holdCode]);
    if (this.passwords.has(key) || this.pendingPasswords.has(key)) return;
    const passwordPage = this.passwordPage;
    console.info(`[Secondary Session] Queued password lookup for hold ${holdCode}, branch ${branchPlant}; main session can continue.`);
    // One secondary page processes its lookups in order. Results retain failures
    // without unhandled promise rejections while the main session is still working.
    const task = this.passwordQueue.then(async (): Promise<{ ok: true } | { ok: false; error: unknown }> => {
      try {
        if (this.closing) throw new Error('The secondary session closed before password lookup completed.');
        const ready = await this.passwordPreparation;
        if (ready && 'error' in ready) throw ready.error;
        if (this.closing) throw new Error('The secondary session closed during preparation.');
        this.passwords.set(key, await passwordPage.findPassword(holdCode, branchPlant));
        return { ok: true };
      } catch (error) {
        console.error(`[Secondary Session] Password lookup failed for hold ${holdCode}, branch ${branchPlant}.`);
        return { ok: false, error };
      }
    });
    this.pendingPasswords.set(key, task);
    this.passwordQueue = task.then(() => {});
  }

  async lookupPassword(holdCode: string, branchPlant: string) {
    this.queuePasswordLookup(holdCode, branchPlant);
    const result = await this.pendingPasswords.get(JSON.stringify([branchPlant, holdCode]));
    if (result && !result.ok) throw result.error;
  }

  async waitForPasswords() {
    await this.waitForPreparation();
    const ready = await this.passwordPreparation;
    if (ready && 'error' in ready) throw ready.error;
    const results = await Promise.all(this.pendingPasswords.values());
    for (const result of results) if (!result.ok) throw result.error;
    // All queued lookups are finished. Retain the passwords and browser session,
    // but leave the hold application through its own Close button.
    await this.passwordPage?.close();
  }

  /** Hand off the existing idle session after all inventory/password work finishes. */
  async secondaryPageForReports(): Promise<Page> {
    await this.waitForPasswords();
    const page = this.secondaryContext?.pages()[0];
    if (!page || page.isClosed()) throw new Error('The secondary JDE session is unavailable for report lookup.');
    return page;
  }

  verifyPasswordAvailable(holdCode: string, branchPlant: string) {
    if (!this.passwords.has(JSON.stringify([branchPlant, holdCode]))) {
      throw new Error(`No password was retrieved for hold ${holdCode} in branch ${branchPlant}.`);
    }
  }

  async release(order: Pick<SalesOrderResult, 'orderNumber' | 'holdCodes'>, branchPlant: string) {
    if (order.holdCodes.length) console.info('[Main Session] Waiting for secondary-session passwords before hold release.');
    await this.waitForPasswords();
    for (const holdCode of new Set(order.holdCodes)) {
      const key = JSON.stringify([branchPlant, holdCode]);
      const password = this.passwords.get(key);
      if (password === undefined) throw new Error(`No password was retrieved for hold ${holdCode} in branch ${branchPlant}.`);
      await new HoldReleasePage(this.mainPage).release(order.orderNumber, holdCode, password);
      this.released.add(JSON.stringify([order.orderNumber, holdCode]));
    }
    if (!order.holdCodes.length) console.info(`[Hold Release] Order ${order.orderNumber}: no populated Hold Code was found during order entry; release skipped.`);
  }

  /** Release a completed order while the main session enters the next one. */
  async releaseInThirdSession(order: Pick<SalesOrderResult, 'orderNumber' | 'holdCodes'>, branchPlant: string) {
    const codes = [...new Set(order.holdCodes)];
    if (!codes.length) {
      console.info(`[Hold Release] Order ${order.orderNumber}: no populated Hold Code; release skipped.`);
      return;
    }
    // Lot preparation owns the temporary third session until its work and cleanup
    // finish. Start a separate release session only afterwards.
    await this.waitForPreparation();
    for (const code of codes) await this.lookupPassword(code, branchPlant);
    if (this.closing) throw new Error('Workflow sessions closed before order hold release.');
    if (!this.releaseStartup) {
      const browser = this.mainPage.context().browser();
      if (!browser) throw new Error('A browser is required for the order hold release session.');
      this.releaseSession = new ThirdSession();
      this.releaseStartup = this.releaseSession.start(browser);
    }
    await this.releaseStartup;
    this.releasePage ??= new HoldReleasePage(this.releaseSession!.getPage());
    for (const code of codes) {
      const password = this.passwords.get(JSON.stringify([branchPlant, code]));
      if (password === undefined) throw new Error(`No password was retrieved for hold ${code} in branch ${branchPlant}.`);
      await this.releasePage.release(order.orderNumber, code, password, false);
      this.released.add(JSON.stringify([order.orderNumber, code]));
    }
  }

  async closeReleaseSession() {
    await this.releasePage?.close();
    await this.releaseSession?.close();
    this.releasePage = undefined;
    this.releaseSession = undefined;
    this.releaseStartup = undefined;
  }

  verifyReleased(order: Pick<SalesOrderResult, 'orderNumber' | 'holdCodes'>) {
    for (const code of order.holdCodes) {
      if (!this.released.has(JSON.stringify([order.orderNumber, code]))) {
        throw new Error(`Hold ${code} on order ${order.orderNumber} has not been verified as released.`);
      }
    }
  }

  async close() {
    this.closing = true;
    try {
      const closed = await Promise.allSettled([
        this.secondaryContext?.close(),
        this.thirdSession?.close(),
        this.releaseSession?.close(),
      ]);
      const failure = closed.find(result => result.status === 'rejected');
      if (failure?.status === 'rejected') throw failure.reason;
    } finally {
      // Context closure cancels active locator waits; queued tasks settle safely.
      await this.preparation;
      await this.thirdPreparation;
      await this.passwordPreparation;
      await this.passwordQueue;
      await this.releaseStartup?.catch(() => {});
      this.preparation = undefined;
      this.thirdPreparation = undefined;
      this.passwordPreparation = undefined;
      this.secondaryContext = undefined;
      this.thirdSession = undefined;
      this.releaseSession = undefined;
      this.releasePage = undefined;
      this.releaseStartup = undefined;
      this.passwordPage = undefined;
      this.passwords.clear();
      this.released.clear();
      this.pendingPasswords.clear();
      this.lotReadiness.clear();
      this.passwordQueue = Promise.resolve();
    }
  }
}
