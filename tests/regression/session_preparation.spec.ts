// File role: Verifies simulated OTC workflow behavior in session_preparation.spec.ts.

import { test, expect } from '@playwright/test';
import { LotPreparation, lot_requirements } from '../../src/utils/lot_preparation';
import { JdeSession } from '../../src/common/session';
import { HoldProcess } from '../../src/pages/otc/48/03_hold_process';
import type { SalesOrderTestData } from '../../src/config/otc/48.config';
import { LotAvailabilityCheck } from '../../src/utils/lot_availability';
import { LotHoldRemoval } from '../../src/utils/lot_hold_removal';
import { FastpathPage } from '../../src/utils/fastpath';
import { InventoryAdjustment } from '../../src/utils/inventory_adjustment';
import type { Page } from '@playwright/test';

// Session coordination simulations must not depend on a user's operational workbook.
function session_input(): SalesOrderTestData {
  return {
    test_no: '1',
    header: { branch_plant: '1501', sold_to: '001', ship_to: '002', customer_po: 'SIMULATED', requested_date: '12/08/2026' },
    details: [{ line_no: 1, quantity_ordered: '75', item_number: 'ITEM1', unit_of_measure: 'TN', location: 'TEST.LOC', lot_number: 'LOT1' }],
    load_build: { vehicle_type: 'TRUCK', mode_of_transport: 'T', carrier_number: '003' },
    others: [],
  };
}

test('login connectivity check reads controls without entering credentials or submitting', async ({ page }) => {
  const methods: string[] = [];
  await page.route('**/*', route => {
    methods.push(route.request().method());
    return route.fulfill({ contentType: 'text/html', body:
      '<label>User ID<input></label><label>Password<input></label><button onclick="window.submitted=true">Sign In</button>' });
  });
  await new JdeSession(page).verify_login_page();
  await expect(page.getByRole('textbox', { name: 'User ID', exact: true })).toHaveValue('');
  await expect(page.getByRole('textbox', { name: 'Password', exact: true })).toHaveValue('');
  expect(methods.every(method => method === 'GET')).toBe(true);
  expect(await page.evaluate(() => Boolean((window as unknown as { submitted?: boolean }).submitted))).toBe(false);
});

test('login connectivity check rejects HTTP failures before checking the form', async ({ page }) => {
  await page.route('**/*', route => route.fulfill({ status: 503, body: 'Unavailable' }));
  await expect(new JdeSession(page).verify_login_page()).rejects.toThrow('HTTP 503');
});

test('returns the main session while secondary login is pending and preserves background failures', async ({ page }) => {
  const original_login = JdeSession.prototype.login;
  const original_prepare = LotPreparation.prototype.prepare;
  LotPreparation.prototype.prepare = async () => [];
  const calls: string[] = [];
  let active_logins = 0;
  let maximum_active_logins = 0;
  let reject_secondary!: (error: Error) => void;
  const secondary_login = new Promise<void>((_, reject) => { reject_secondary = reject; });
  JdeSession.prototype.login = async function (session = 'primary') {
    calls.push(session);
    active_logins += 1;
    maximum_active_logins = Math.max(maximum_active_logins, active_logins);
    try {
      if (session === 'secondary') await secondary_login;
    } finally {
      active_logins -= 1;
    }
  };
  const holds = new HoldProcess(page);
  try {
    await holds.start(session_input(), true);
    expect(calls).toEqual(['primary', 'secondary']);
    expect(maximum_active_logins).toBe(1);
    expect(calls).not.toContain('third');
    expect(holds.get_lot_preparation_results()).toEqual([]);
    reject_secondary(new Error('Secondary login rejected'));
    await expect(holds.wait_for_preparation()).rejects.toThrow('Secondary login rejected');
  } finally {
    reject_secondary(new Error('Test cleanup'));
    await holds.close();
    JdeSession.prototype.login = original_login;
    LotPreparation.prototype.prepare = original_prepare;
  }
});

test('does not start a third session when no lot holds are needed', async ({ page }) => {
  const original_login = JdeSession.prototype.login;
  const original_prepare = LotPreparation.prototype.prepare;
  LotPreparation.prototype.prepare = async () => [];
  JdeSession.prototype.login = async function (session = 'primary') {
    if (session === 'third') throw new Error('Third login failed');
  };
  const holds = new HoldProcess(page);
  try {
    await holds.start(session_input(), true);
    await holds.wait_for_preparation();
    holds.get_third_session().verify_closed();
  } finally {
    await holds.close();
    JdeSession.prototype.login = original_login;
    LotPreparation.prototype.prepare = original_prepare;
  }
});

for (const mode of ['parallel', 'failure', 'single', 'two', 'existing', 'startup-failure', 'adjustment-failure'] as const) {
  test(`starts a temporary third session only after three distinct new lots: ${mode}`, async ({ page }) => {
    const use_third = !['single', 'two', 'existing'].includes(mode);
    const originals = {
      login: JdeSession.prototype.login, read: LotAvailabilityCheck.prototype.read_many,
      close: LotAvailabilityCheck.prototype.close, remove: LotHoldRemoval.prototype.remove_many,
      navigate: FastpathPage.prototype.navigate_to,
      add: InventoryAdjustment.prototype.add_many,
    };
    const pages = new Map<string, Page>();
    const assignments = new Map<string, string[]>();
    const events: string[] = [];
    let release_stock!: () => void, release_third!: () => void, release_secondary!: () => void, release_adjustment!: () => void;
    const stock_gate = new Promise<void>(resolve => { release_stock = resolve; });
    const third_gate = new Promise<void>(resolve => { release_third = resolve; });
    const secondary_gate = new Promise<void>(resolve => { release_secondary = resolve; });
    const adjustment_gate = new Promise<void>(resolve => { release_adjustment = resolve; });
    JdeSession.prototype.login = async function (session = 'primary') {
      const target = (this as unknown as { page: Page }).page;
      pages.set(session, target); events.push(`login:${session}`);
      if (session === 'third' && mode === 'startup-failure') throw new Error('Third login failed');
      await target.setContent('<button id="drop_mainmenu">Menu</button><iframe name="e1menuAppIframe"></iframe>');
      await target.frames().find(frame => frame.name() === 'e1menuAppIframe')!.setContent(
        '<label>Hold Code<input></label><label>Branch/Plant<input></label>');
    };
    LotAvailabilityCheck.prototype.read_many = async function (requirements, on_result) {
      expect(events).not.toContain('stock:start'); // Exactly one inquiry pass.
      events.push('stock:start'); await stock_gate;
      const results = requirements.map(requirement => {
        const result = { lot_exists: mode === 'existing', location_exists: mode === 'existing',
          on_hand_quantity: mode === 'existing' ? requirement.quantity_required : '0', lot_status_code: mode === 'existing' ? 'T' : '' };
        on_result?.(requirement, result);
        return result;
      });
      if (use_third) {
        await expect.poll(() => pages.has('third')).toBe(true);
        expect(events).not.toContain('stock:done');
      }
      events.push('stock:done');
      return results;
    };
    InventoryAdjustment.prototype.add_many = async function () {
      events.push('adjustment:start');
      await adjustment_gate;
      if (mode === 'adjustment-failure') throw new Error('Adjustment save failed');
      events.push('adjustment:done');
    };
    LotAvailabilityCheck.prototype.close = async function () { events.push('availability:close'); };
    LotHoldRemoval.prototype.remove_many = async function (requirements, on_removed) {
      const target = (this as unknown as { page: Page }).page;
      const session = [...pages.entries()].find(([, candidate]) => candidate === target)?.[0];
      if (!session) throw new Error('Unknown hold-removal session');
      expect(events).toContain('stock:done');
      expect(assignments.has(session)).toBe(false);
      assignments.set(session, requirements.map(requirement => requirement.lot_number));
      events.push(`holds:${session}:start`);
      if (session === 'third' && mode === 'failure') throw new Error('Third hold save failed');
      // One saved lot is usable while both sessions still have holds in progress.
      if ((mode === 'parallel' && session === 'third') || mode === 'existing') on_removed?.(requirements[0]);
      await (session === 'third' ? third_gate : secondary_gate);
      for (const requirement of requirements) on_removed?.(requirement);
      events.push(`holds:${session}:done`);
    };
    FastpathPage.prototype.navigate_to = async function (application) {
      expect(application).toBe('P42090'); events.push('password:start');
    };
    const input = session_input();
    const detail = input.details[0];
    input.details = [
      { ...detail, line_no: 1, lot_number: 'LOT1' },
      { ...detail, line_no: 2, lot_number: 'LOT1', location: 'OTHER.LOC' },
      ...(mode === 'single' ? [] : [
        { ...detail, line_no: 3, lot_number: 'LOT2' },
        ...(mode === 'two' ? [] : [{ ...detail, line_no: 4, lot_number: 'LOT3' }]),
      ]),
    ];
    const holds = new HoldProcess(page);
    try {
      await holds.start(input, true);
      await expect.poll(() => events.includes('stock:start')).toBe(true);
      expect(pages.has('third')).toBe(false);
      expect(assignments.size).toBe(0);
      release_stock();
      let settled = false;
      const preparation = holds.wait_for_preparation().then(() => { settled = true; return null; }, error => { settled = true; return error; });
      if (mode !== 'existing') {
        await expect.poll(() => events.includes('adjustment:start')).toBe(true);
        if (use_third) {
          await expect.poll(() => pages.has('third')).toBe(true);
          expect(new Set([...pages.values()].map(target => target.context())).size).toBe(3);
        } else expect(pages.has('third')).toBe(false);
        expect(assignments.size).toBe(0); // login overlaps creation, holds wait for its save.
        release_adjustment();
      }
      if (mode === 'startup-failure' || mode === 'adjustment-failure') {
        expect(String(await preparation)).toContain(mode === 'startup-failure' ? 'Third login failed' : 'Adjustment save failed');
        expect(assignments.size).toBe(0);
        expect(events).not.toContain('password:start');
        expect(pages.get('third')!.isClosed()).toBe(true);
        holds.get_third_session().verify_closed();
        return;
      }
      await expect.poll(() => assignments.size).toBe(use_third ? 2 : 1);
      expect(assignments.get('third')).toEqual(use_third ? ['LOT1', 'LOT3'] : undefined);
      expect(assignments.get('secondary')).toEqual(use_third ? ['LOT2'] : mode === 'single' ? ['LOT1'] : mode === 'two' ? ['LOT1', 'LOT2'] : ['LOT1', 'LOT2', 'LOT3']);
      expect(events.indexOf('availability:close')).toBeLessThan(events.indexOf('holds:secondary:start'));
      const requirements = lot_requirements(input);
      const ready = new Set<string>();
      const lot_waits = requirements.map(requirement => holds.wait_for_lot(requirement).then(() => {
        ready.add(`${requirement.lot_number}/${requirement.location}`);
        return null;
      }, error => error));
      if (mode === 'parallel' || mode === 'existing') {
        // Both locations and repeated lines for LOT1 share its successful hold save.
        await expect.poll(() => ready.size).toBe(2);
        expect([...ready].every(key => key.startsWith('LOT1/'))).toBe(true);
        expect(settled).toBe(false);
      }
      expect(events).not.toContain('password:start');
      release_third();
      if (use_third) {
        if (mode === 'parallel') await expect.poll(() => events.includes('holds:third:done')).toBe(true);
        await expect.poll(() => pages.get('third')!.isClosed()).toBe(true);
        expect(settled).toBe(false);
        expect(events).not.toContain('password:start');
      }
      release_secondary();
      const failure = await preparation;
      const lot_failures = await Promise.all(lot_waits);
      if (mode === 'failure') {
        expect(String(failure)).toContain('Third hold save failed');
        expect(events).toContain('holds:secondary:done');
        expect(events).not.toContain('password:start');
        expect(lot_failures.filter(Boolean).map(String)).toEqual(expect.arrayContaining(['Error: Third hold save failed']));
      } else {
        expect(failure).toBeNull();
        await holds.verify_ready();
        expect(events).toContain('password:start');
        if (use_third) expect(events.indexOf('password:start')).toBeGreaterThan(events.indexOf('holds:third:done'));
        expect(events.indexOf('password:start')).toBeGreaterThan(events.indexOf('holds:secondary:done'));
        expect(pages.has('third')).toBe(use_third);
        holds.get_third_session().verify_closed();
        expect(lot_failures).toEqual(requirements.map(() => null));
      }
    } finally {
      release_stock(); release_third(); release_secondary(); release_adjustment();
      await holds.close();
      JdeSession.prototype.login = originals.login;
      LotAvailabilityCheck.prototype.read_many = originals.read;
      LotAvailabilityCheck.prototype.close = originals.close;
      LotHoldRemoval.prototype.remove_many = originals.remove;
      FastpathPage.prototype.navigate_to = originals.navigate;
      InventoryAdjustment.prototype.add_many = originals.add;
    }
  });
}
