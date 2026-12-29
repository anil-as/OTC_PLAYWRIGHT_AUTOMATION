// File role: Implements JDE page interactions for the OTC48 process in 09_confirm_load.ts.

import { expect, type Page } from '@playwright/test';
import { otc48_config } from '../../../config/otc/48.config';
import { JdeForm } from '../../../common/form';
import { confirm_load_locators, jde_locators } from '../../../common/locators';
import { FastpathPage } from '../../../utils/fastpath';
import { JdeMessageProcessor, is_jde_navigation_interruption } from '../../../utils/jde_messages';

export interface ConfirmLoadResult {
  load_number: string;
  confirmation_forms: number;
  confirmation_submitted: true;
}

/** P4960 load confirmation in the original main session after Pick Confirm. */
export class ConfirmLoadPage {
  private readonly form: JdeForm;
  private readonly messages: JdeMessageProcessor;
  private confirmation_active = false;
  private application_open = false;

  constructor(private readonly page: Page) {
    this.form = new JdeForm(page, {
      description: 'Invalid Version error in Confirm Load',
      // The user explicitly permits this recorded error to be acknowledged with
      // OK. Multiple errors or a different issue title must still stop the flow.
      matches: messages => {
        if (!this.confirmation_active || messages.errors !== 1) return false;
        const issue_only = messages.text.replace(/^This form has\s+\d+\s+Errors?\s+(?:and\s+)?\d+\s+Warnings?/i, '').trim();
        // Compact panels can render the summary and sole title on one line.
        return /^(?:ERROR:\s*)?Invalid\s+Version$/i.test(issue_only)
          || /(?:^|\n)\s*(?:ERROR:\s*)?Invalid\s+Version\s*(?=\n|$)/i.test(messages.text);
      },
    });
    this.messages = new JdeMessageProcessor(this.form);
  }

  private load_filter() {
    // P4960's saved query may omit the header filter entirely. The grid QBE
    // remains available and must be distinguished from any same-named header.
    return this.form.frame.getByRole('textbox', { name: 'Load Number', exact: true })
      .and(this.form.frame.locator('input[name^="qbe"]'));
  }

  /** Recognize Work with Loads by its query controls and absence of a confirmation OK. */
  private async is_inquiry() {
    return await this.load_filter().isVisible()
      && await this.form.frame.getByRole('button', { name: 'Find (Ctrl+Alt+I)', exact: true }).isVisible()
      && await this.form.frame.locator(confirm_load_locators.query_list).isVisible()
      && !(await this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true }).isVisible());
  }

  /** Apply the configured query and current load before a checked read-only Find. */
  private async find(load_number: string, enter: boolean) {
    const query = this.form.frame.locator(confirm_load_locators.query_list);
    if (await query.inputValue() !== otc48_config.confirm_load.query) {
      await this.form.act(() => query.selectOption(otc48_config.confirm_load.query));
    }
    await expect(query).toHaveValue(otc48_config.confirm_load.query);
    const filter = this.load_filter();
    await this.form.act(() => filter.fill(load_number));
    await this.messages.check_action(() => enter
      ? this.form.submit_action(() => filter.press('Enter'))
      : this.form.submit_button('Find (Ctrl+Alt+I)'), 'find load for confirmation');
    await expect(filter, 'Keep load confirmation scoped to the current load').toHaveValue(load_number);
  }

  /** Require exactly one returned load matching the current number before selecting it. */
  private async select_current_load(load_number: string) {
    const header = this.form.frame.locator('td.JSGridHeaderCell').filter({ hasText: /^\s*Load\s*Number\s*$/i });
    await expect(header, 'Identify the load inquiry grid').toHaveCount(1);
    const grid_id = (await header.locator('..').getAttribute('id'))?.match(/^hdrRow([\w.-]+)$/)?.[1];
    const column = await header.getAttribute('colindex');
    if (!grid_id || !column || !/^\d+$/.test(column)) throw new Error('Cannot identify the load confirmation grid and Load Number column.');
    const records = this.form.frame.locator(`input[type="checkbox"][name="grs${grid_id}"]`);
    await expect(records, `Find exactly one load record for ${load_number}`).toHaveCount(1, { timeout: 60_000 });
    const cells = this.form.frame.locator(`tr[id^="G${grid_id}_R"] > td[colindex="${column}"]`)
      .filter({ hasText: new RegExp(`^\\s*${load_number}\\s*$`) });
    await expect(cells, 'Returned row must belong to the current load').toHaveCount(1);
    await this.form.act(() => this.form.frame.locator(`input[id="selectAll${grid_id}"]`).check());
    await expect(records).toBeChecked();
  }

  /** Identify actual form transitions; changing warnings or checkbox labels is not a new form. */
  private async form_signature() {
    try {
      // Capture the heading and controls together: separate browser calls can
      // combine the previous heading with the next form's controls during navigation.
      return await this.form.frame.locator('body').evaluateAll((bodies, heading_selector) => {
        const body = bodies[0];
        if (!body || document.readyState === 'loading') return undefined;
        const visible = (element: Element) => {
          const bounds = element.getBoundingClientRect();
          return bounds.width > 0 && bounds.height > 0 && getComputedStyle(element).visibility !== 'hidden';
        };
        const heading = Array.from(body.querySelectorAll(heading_selector)).filter(visible)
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
      }, jde_locators.form_heading);
    } catch (error) {
      // A replaced document is temporarily unreadable, not evidence that the
      // save failed. The existing bounded destination poll will read it again.
      if (is_jde_navigation_interruption(error)) return undefined;
      throw error;
    }
  }

  /** Require an unchanged readable identity across rendering polls before another OK. */
  private settled_form_reader() {
    let candidate: Awaited<ReturnType<ConfirmLoadPage['form_signature']>>;
    let since = 0;
    return async () => {
      const snapshot = await this.form_signature();
      if (!snapshot || snapshot.key !== candidate?.key) {
        candidate = snapshot;
        since = Date.now();
        return undefined;
      }
      return Date.now() - since >= 250 ? snapshot : undefined;
    };
  }

  /** Select and verify fetched lines; a stable enabled empty form can still advance once. */
  private async select_confirmation_lines() {
    const all = this.form.frame.getByRole('checkbox', { name: confirm_load_locators.select_all_records });
    if (!(await all.isVisible())) return;
    const lines = this.form.frame.locator(confirm_load_locators.data_rows).getByRole('checkbox');
    let empty_shipment = false;
    let empty_form_key: string | undefined;
    let empty_since = 0;
    let reached_inquiry = false;
    let failure: { error: unknown } | undefined;
    await expect.poll(async () => {
      try {
        await this.form.wait_for_idle();
        // Navigation can also finish before line selection starts. Inquiry's
        // select-all header is not a shipment grid and must never be clicked here.
        if (await this.is_inquiry()) {
          this.confirmation_active = false;
          await this.messages.abort_on_errors('finish load confirmation before selecting lines');
          reached_inquiry = true;
          return true;
        }
        await this.messages.abort_on_errors('read fetched load confirmation lines');
        if (await lines.count() > 0) return true;
        // Empty JDE grids do not consistently expose a "No records found" cell.
        // Allow rendering to settle with an enabled OK before accepting no lines.
        const snapshot = await this.form_signature();
        if (!snapshot || snapshot.key !== empty_form_key) {
          empty_form_key = snapshot?.key;
          empty_since = Date.now();
          return false;
        }
        empty_shipment = Date.now() - empty_since >= 1000;
        return empty_shipment;
      } catch (error) {
        failure = { error };
        return true;
      }
    }, { timeout: 15_000, message: 'Wait for fetched load confirmation lines or a settled empty form' }).toBe(true);
    if (failure) throw failure.error;
    if (reached_inquiry) return;
    if (empty_shipment) {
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

  /** Submit the current load through acknowledged form transitions with bounded warning and Invalid Version handling. */
  async confirm(load_number: string, close_after = true): Promise<ConfirmLoadResult> {
    load_number = load_number.trim();
    if (!/^\d+$/.test(load_number)) throw new Error('Confirm Load requires the current numeric load number.');
    const { application, version, max_confirmation_forms: max_confirmation_forms } = otc48_config.confirm_load;
    if (!this.application_open) {
      await new FastpathPage(this.page).navigate_to(`${application} ${version}`, this.load_filter());
      this.application_open = true;
    }
    await this.form.wait_for_idle();
    await this.messages.abort_on_errors('prepare Confirm Load inquiry');
    await expect.poll(() => this.is_inquiry(), { timeout: 60_000, message: 'Wait for Confirm Load inquiry' }).toBe(true);
    await this.find(load_number, true);
    await this.select_current_load(load_number);
    await this.form.click_button('Row (Ctrl+Alt+R)');
    const ok = this.form.frame.getByRole('button', { name: 'OK (Ctrl+Alt+O)', exact: true });
    this.confirmation_active = true;
    let confirmation_forms = 0;
    try {
      await this.messages.action_and_continue(
        () => this.form.act(() => this.form.frame.getByText('Confirm Load', { exact: true }).click()),
        async () => await ok.isVisible() && !(await this.is_inquiry()), 'open load confirmation');

      // JDE returns to the original Confirm Load form after Shipment Confirmation.
      // A prior visit is valid after acknowledged intervening transitions; only
      // an immediate repeat without advancement would replay the current save.
      let last_submitted_key: string | undefined;
      while (!(await this.is_inquiry())) {
        await this.select_confirmation_lines();
        let before: Awaited<ReturnType<ConfirmLoadPage['form_signature']>>;
        const read_before = this.settled_form_reader();
        let read_failure: { error: unknown } | undefined;
        let reached_inquiry = false;
        await expect.poll(async () => {
          try {
            await this.form.wait_for_idle();
            // The acknowledged save can finish after the outer loop's inquiry
            // check, while this poll is waiting for the transient final OK form.
            // Recognize that destination rather than waiting for an OK that is gone.
            if (await this.is_inquiry()) {
              this.confirmation_active = false;
              await this.messages.abort_on_errors('finish load confirmation at inquiry');
              reached_inquiry = true;
              return true;
            }
            await this.messages.abort_on_errors('read load confirmation form');
            before = await read_before();
            return before !== undefined;
          } catch (error) {
            read_failure = { error };
            return true;
          }
        }, { timeout: 30_000, message: 'Wait for a readable Confirm Load form before submitting OK' }).toBe(true);
        if (read_failure) throw read_failure.error;
        if (reached_inquiry) break;
        if (!before) throw new Error('Cannot identify the current Confirm Load form; no additional OK will be submitted.');
        const current = before;
        if (before.key === last_submitted_key || confirmation_forms >= max_confirmation_forms) {
          throw new Error(`Confirm Load did not advance to a new form after ${confirmation_forms} submissions; stopping without repeating a save.`);
        }
        last_submitted_key = before.key;
        console.info(`[Confirm Load] Load ${load_number}: submitting "${before.heading}".`);
        const read_after = this.settled_form_reader();
        let submitted = false;
        await this.messages.action_and_continue(async () => {
          if (submitted) {
            // The permitted Invalid Version acknowledgement can race the return
            // to inquiry. Wait for a readable destination before arming a POST
            // listener or looking for an OK belonging to a disappearing form.
            const read_acknowledgement = this.settled_form_reader();
            let destination: 'inquiry' | 'form' | undefined;
            let snapshot: Awaited<ReturnType<ConfirmLoadPage['form_signature']>>;
            let failure: { error: unknown } | undefined;
            await expect.poll(async () => {
              try {
                await this.form.wait_for_idle();
                if (await this.is_inquiry()) {
                  this.confirmation_active = false;
                  await this.messages.abort_on_errors('finish load confirmation before error acknowledgement');
                  destination = 'inquiry';
                  return true;
                }
                await this.messages.abort_on_errors('read load confirmation before error acknowledgement');
                snapshot = await read_acknowledgement();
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
          await this.form.submit_button('OK (Ctrl+Alt+O)');
        }, async () => {
          if (await this.is_inquiry()) return true;
          const after = await read_after();
          return after !== undefined && after.key !== current.key;
        }, 'confirm load form');
        confirmation_forms++;
      }
    } finally {
      // Querying/closing the inquiry and every other workflow page stay strict.
      this.confirmation_active = false;
    }
    // Refresh once after the entire dialog sequence; this is an inquiry action,
    // never another confirmation submission. The recording supplies no status code.
    await this.find(load_number, false);
    if (close_after) {
      await this.form.close_application(this.load_filter());
      this.application_open = false;
    }
    console.info(`[Confirm Load] Load ${load_number}: confirmation submitted; inquiry refreshed and application ${close_after ? 'closed' : 'kept open for the next load'}.`);
    return { load_number: load_number, confirmation_forms: confirmation_forms, confirmation_submitted: true };
  }
}
