import { expect, type Page } from '@playwright/test';
import { otc48Config } from '../../../config/OTC/48.config';
import { JdeForm } from '../../../common/form';
import { confirmLoadLocators, jdeLocators } from '../../../common/locators';
import { FastpathPage } from '../../../utils/Fastpath';
import { JdeMessageProcessor, isJdeNavigationInterruption } from '../../../utils/jdeMessages';

export interface ConfirmLoadResult {
  loadNumber: string;
  confirmationForms: number;
  confirmationSubmitted: true;
}

/** P4960 load confirmation in the original main session after Pick Confirm. */
export class ConfirmLoadPage {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  private confirmationActive = false;
  private applicationOpen = false;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page, {
      description: 'Invalid Version error in Confirm Load',
      // The user explicitly permits this recorded error to be acknowledged with
      // OK. Multiple errors or a different issue title must still stop the flow.
      matches: messages => {
        if (!this.confirmationActive || messages.errors !== 1) return false;
        const issueOnly = messages.text.replace(/^This form has\s+\d+\s+Errors?\s+(?:and\s+)?\d+\s+Warnings?/i, '').trim();
        // Compact panels can render the summary and sole title on one line.
        return /^(?:ERROR:\s*)?Invalid\s+Version$/i.test(issueOnly)
          || /(?:^|\n)\s*(?:ERROR:\s*)?Invalid\s+Version\s*(?=\n|$)/i.test(messages.text);
      },
    });
    this.messages = new JdeMessageProcessor(this.form);
  }

  private loadFilter() {
    // As in load approval, the recorded inquiry exposes a single header/QBE control.
    return this.form.frame.getByRole('textbox', { name: 'Load Number', exact: true });
  }

  private async isInquiry() {
    return await this.loadFilter().isVisible()
      && await this.form.frame.getByRole('button', { name: 'Find (Ctrl+Alt+I)', exact: true }).isVisible()
      && await this.form.frame.locator(confirmLoadLocators.queryList).isVisible()
      && !(await this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true }).isVisible());
  }

  private async find(loadNumber: string, enter: boolean) {
    const query = this.form.frame.locator(confirmLoadLocators.queryList);
    if (await query.inputValue() !== otc48Config.confirmLoad.query) {
      await this.form.act(() => query.selectOption(otc48Config.confirmLoad.query));
    }
    await expect(query).toHaveValue(otc48Config.confirmLoad.query);
    const filter = this.loadFilter();
    await this.form.act(() => filter.fill(loadNumber));
    await this.messages.checkAction(() => enter
      ? this.form.submitAction(() => filter.press('Enter'))
      : this.form.submitButton('Find (Ctrl+Alt+I)'), 'find load for confirmation');
    await expect(filter, 'Keep load confirmation scoped to the current load').toHaveValue(loadNumber);
  }

  private async selectCurrentLoad(loadNumber: string) {
    const header = this.form.frame.locator('td.JSGridHeaderCell').filter({ hasText: /^\s*Load\s*Number\s*$/i });
    await expect(header, 'Identify the load inquiry grid').toHaveCount(1);
    const gridId = (await header.locator('..').getAttribute('id'))?.match(/^hdrRow([\w.-]+)$/)?.[1];
    const column = await header.getAttribute('colindex');
    if (!gridId || !column || !/^\d+$/.test(column)) throw new Error('Cannot identify the load confirmation grid and Load Number column.');
    const records = this.form.frame.locator(`input[type="checkbox"][name="grs${gridId}"]`);
    await expect(records, `Find exactly one load record for ${loadNumber}`).toHaveCount(1, { timeout: 60_000 });
    const cells = this.form.frame.locator(`tr[id^="G${gridId}_R"] > td[colindex="${column}"]`)
      .filter({ hasText: new RegExp(`^\\s*${loadNumber}\\s*$`) });
    await expect(cells, 'Returned row must belong to the current load').toHaveCount(1);
    await this.form.act(() => this.form.frame.locator(`input[id="selectAll${gridId}"]`).check());
    await expect(records).toBeChecked();
  }

  /** Identify actual form transitions; changing warnings or checkbox labels is not a new form. */
  private async formSignature() {
    try {
      // Capture the heading and controls together: separate browser calls can
      // combine the previous heading with the next form's controls during navigation.
      return await this.form.frame.locator('body').evaluateAll((bodies, headingSelector) => {
        const body = bodies[0];
        if (!body || document.readyState === 'loading') return undefined;
        const visible = (element: Element) => {
          const bounds = element.getBoundingClientRect();
          return bounds.width > 0 && bounds.height > 0 && getComputedStyle(element).visibility !== 'hidden';
        };
        const heading = Array.from(body.querySelectorAll(headingSelector)).filter(visible)
          .map(element => element.textContent || '').join(' ').replace(/\s+/g, ' ').trim();
        if (!heading) return undefined;
        const ok = Array.from(body.querySelectorAll('button, input, [role="button"]'))
          .find(element => {
            const label = element.getAttribute('aria-label') || element.getAttribute('title')
              || element.getAttribute('value') || element.textContent;
            return visible(element) && label?.trim() === 'OK (Ctrl+Alt+O)';
          });
        if (!ok || ok.matches(':disabled, [aria-disabled="true"]')) return undefined;
        // Toolbar/menu buttons can appear or disappear while the same form is
        // rendering. Only the OK control and business fields identify the form.
        const fields = 'textarea, select, input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"])';
        const controls = Array.from(body.querySelectorAll('input:not([type="hidden"]), textarea, select, button, [role="button"]'))
          .filter(element => visible(element) && (element === ok || element.matches(fields)))
          .map(element => ({
            tag: element.tagName, id: element.id, name: element.getAttribute('name'), type: element.getAttribute('type'),
          }));
        return { heading, key: JSON.stringify([heading, controls]) };
      }, jdeLocators.formHeading);
    } catch (error) {
      // A replaced document is temporarily unreadable, not evidence that the
      // save failed. The existing bounded destination poll will read it again.
      if (isJdeNavigationInterruption(error)) return undefined;
      throw error;
    }
  }

  /** Require an unchanged readable identity across rendering polls before another OK. */
  private settledFormReader() {
    let candidate: Awaited<ReturnType<ConfirmLoadPage['formSignature']>>;
    let since = 0;
    return async () => {
      const snapshot = await this.formSignature();
      if (!snapshot || snapshot.key !== candidate?.key) {
        candidate = snapshot;
        since = Date.now();
        return undefined;
      }
      return Date.now() - since >= 250 ? snapshot : undefined;
    };
  }

  private async selectConfirmationLines() {
    const all = this.form.frame.getByRole('checkbox', { name: confirmLoadLocators.selectAllRecords });
    if (!(await all.isVisible())) return;
    const lines = this.form.frame.locator(confirmLoadLocators.dataRows).getByRole('checkbox');
    let emptyShipment = false;
    let emptyFormKey: string | undefined;
    let emptySince = 0;
    let reachedInquiry = false;
    let failure: { error: unknown } | undefined;
    await expect.poll(async () => {
      try {
        await this.form.waitForIdle();
        // Navigation can also finish before line selection starts. Inquiry's
        // select-all header is not a shipment grid and must never be clicked here.
        if (await this.isInquiry()) {
          this.confirmationActive = false;
          await this.messages.abortOnErrors('finish load confirmation before selecting lines');
          reachedInquiry = true;
          return true;
        }
        await this.messages.abortOnErrors('read fetched load confirmation lines');
        if (await lines.count() > 0) return true;
        // Empty JDE grids do not consistently expose a "No records found" cell.
        // Allow rendering to settle with an enabled OK before accepting no lines.
        const snapshot = await this.formSignature();
        if (!snapshot || snapshot.key !== emptyFormKey) {
          emptyFormKey = snapshot?.key;
          emptySince = Date.now();
          return false;
        }
        emptyShipment = Date.now() - emptySince >= 1000;
        return emptyShipment;
      } catch (error) {
        failure = { error };
        return true;
      }
    }, { timeout: 15_000, message: 'Wait for fetched load confirmation lines or a settled empty form' }).toBe(true);
    if (failure) throw failure.error;
    if (reachedInquiry) return;
    if (emptyShipment) {
      // A header checkbox can remain visible on an empty grid. There
      // is nothing to select; the caller must still submit OK and verify advancement.
      console.info('[Confirm Load] No fetched confirmation lines after loading; continuing without selecting lines.');
      return;
    }
    await this.form.act(() => all.check());
    await expect(all).toBeChecked();
    await expect(lines, 'Find fetched load confirmation lines').not.toHaveCount(0);
    await expect.poll(() => lines.evaluateAll(elements => elements.every(element => (element as HTMLInputElement).checked)), {
      timeout: 15_000, message: 'Verify every fetched load confirmation line is selected',
    }).toBe(true);
  }

  async confirm(loadNumber: string, closeAfter = true): Promise<ConfirmLoadResult> {
    loadNumber = loadNumber.trim();
    if (!/^\d+$/.test(loadNumber)) throw new Error('Confirm Load requires the current numeric load number.');
    const { application, version, maxConfirmationForms } = otc48Config.confirmLoad;
    if (!this.applicationOpen) {
      await new FastpathPage(this.page).navigateTo(`${application} ${version}`, this.loadFilter());
      this.applicationOpen = true;
    }
    await this.form.waitForIdle();
    await this.messages.abortOnErrors('prepare Confirm Load inquiry');
    await expect.poll(() => this.isInquiry(), { timeout: 60_000, message: 'Wait for Confirm Load inquiry' }).toBe(true);
    await this.find(loadNumber, true);
    await this.selectCurrentLoad(loadNumber);
    await this.form.clickButton('Row (Ctrl+Alt+R)');
    const ok = this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true });
    this.confirmationActive = true;
    let confirmationForms = 0;
    try {
      await this.messages.actionAndContinue(
        () => this.form.act(() => this.form.frame.getByText('Confirm Load', { exact: true }).click()),
        async () => await ok.isVisible() && !(await this.isInquiry()), 'open load confirmation');

      // JDE returns to the original Confirm Load form after Shipment Confirmation.
      // A prior visit is valid after acknowledged intervening transitions; only
      // an immediate repeat without advancement would replay the current save.
      let lastSubmittedKey: string | undefined;
      while (!(await this.isInquiry())) {
        await this.selectConfirmationLines();
        let before: Awaited<ReturnType<ConfirmLoadPage['formSignature']>>;
        const readBefore = this.settledFormReader();
        let readFailure: { error: unknown } | undefined;
        let reachedInquiry = false;
        await expect.poll(async () => {
          try {
            await this.form.waitForIdle();
            // The acknowledged save can finish after the outer loop's inquiry
            // check, while this poll is waiting for the transient final OK form.
            // Recognize that destination rather than waiting for an OK that is gone.
            if (await this.isInquiry()) {
              this.confirmationActive = false;
              await this.messages.abortOnErrors('finish load confirmation at inquiry');
              reachedInquiry = true;
              return true;
            }
            await this.messages.abortOnErrors('read load confirmation form');
            before = await readBefore();
            return before !== undefined;
          } catch (error) {
            readFailure = { error };
            return true;
          }
        }, { timeout: 30_000, message: 'Wait for a readable Confirm Load form before submitting OK' }).toBe(true);
        if (readFailure) throw readFailure.error;
        if (reachedInquiry) break;
        if (!before) throw new Error('Cannot identify the current Confirm Load form; no additional OK will be submitted.');
        const current = before;
        if (before.key === lastSubmittedKey || confirmationForms >= maxConfirmationForms) {
          throw new Error(`Confirm Load did not advance to a new form after ${confirmationForms} submissions; stopping without repeating a save.`);
        }
        lastSubmittedKey = before.key;
        console.info(`[Confirm Load] Load ${loadNumber}: submitting "${before.heading}".`);
        const readAfter = this.settledFormReader();
        let submitted = false;
        await this.messages.actionAndContinue(async () => {
          if (submitted) {
            // The permitted Invalid Version acknowledgement can race the return
            // to inquiry. Wait for a readable destination before arming a POST
            // listener or looking for an OK belonging to a disappearing form.
            const readAcknowledgement = this.settledFormReader();
            let destination: 'inquiry' | 'form' | undefined;
            let snapshot: Awaited<ReturnType<ConfirmLoadPage['formSignature']>>;
            let failure: { error: unknown } | undefined;
            await expect.poll(async () => {
              try {
                await this.form.waitForIdle();
                if (await this.isInquiry()) {
                  this.confirmationActive = false;
                  await this.messages.abortOnErrors('finish load confirmation before error acknowledgement');
                  destination = 'inquiry';
                  return true;
                }
                await this.messages.abortOnErrors('read load confirmation before error acknowledgement');
                snapshot = await readAcknowledgement();
                if (!snapshot) return false;
                destination = 'form';
                return true;
              } catch (error) {
                failure = { error };
                return true;
              }
            }, { timeout: 30_000, message: 'Wait for a readable Confirm Load acknowledgement or return to inquiry' }).toBe(true);
            if (failure) throw failure.error;
            if (destination === 'inquiry' || snapshot?.key !== current.key) return;
          }
          submitted = true;
          await this.form.submitButton('OK (Ctrl+Alt+O)');
        }, async () => {
          if (await this.isInquiry()) return true;
          const after = await readAfter();
          return after !== undefined && after.key !== current.key;
        }, 'confirm load form');
        confirmationForms++;
      }
    } finally {
      // Querying/closing the inquiry and every other workflow page stay strict.
      this.confirmationActive = false;
    }
    // Refresh once after the entire dialog sequence; this is an inquiry action,
    // never another confirmation submission. The recording supplies no status code.
    await this.find(loadNumber, false);
    if (closeAfter) {
      await this.form.closeApplication(this.loadFilter());
      this.applicationOpen = false;
    }
    console.info(`[Confirm Load] Load ${loadNumber}: confirmation submitted; inquiry refreshed and application ${closeAfter ? 'closed' : 'kept open for the next load'}.`);
    return { loadNumber, confirmationForms, confirmationSubmitted: true };
  }
}
