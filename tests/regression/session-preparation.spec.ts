import { test, expect } from '@playwright/test';
import { LotPreparation, lotRequirements } from '../../src/utils/LotPreparation';
import { JdeSession } from '../../src/common/session';
import { HoldProcess } from '../../src/pages/OTC/48/03_HOLD_PROCESS';
import { readSalesOrderTestData } from '../../src/utils/excelReader';
import { LotAvailabilityCheck } from '../../src/utils/LotAvailability';
import { LotHoldRemoval } from '../../src/utils/LotHoldRemoval';
import { FastpathPage } from '../../src/utils/Fastpath';
import { InventoryAdjustment } from '../../src/utils/InventoryAdjustment';
import type { Page } from '@playwright/test';

test('returns the main session while secondary login is pending and preserves background failures', async ({ page }) => {
  const originalLogin = JdeSession.prototype.login;
  const originalPrepare = LotPreparation.prototype.prepare;
  LotPreparation.prototype.prepare = async () => [];
  const calls: string[] = [];
  let rejectSecondary!: (error: Error) => void;
  const secondaryLogin = new Promise<void>((_, reject) => { rejectSecondary = reject; });
  JdeSession.prototype.login = async function (session = 'primary') {
    calls.push(session);
    if (session === 'secondary') await secondaryLogin;
  };
  const holds = new HoldProcess(page);
  try {
    await holds.start(readSalesOrderTestData(), true);
    expect(calls).toEqual(expect.arrayContaining(['primary', 'secondary']));
    expect(calls).not.toContain('third');
    expect(holds.getLotPreparationResults()).toEqual([]);
    rejectSecondary(new Error('Secondary login rejected'));
    await expect(holds.waitForPreparation()).rejects.toThrow('Secondary login rejected');
  } finally {
    rejectSecondary(new Error('Test cleanup'));
    await holds.close();
    JdeSession.prototype.login = originalLogin;
    LotPreparation.prototype.prepare = originalPrepare;
  }
});

test('does not start a third session when no lot holds are needed', async ({ page }) => {
  const originalLogin = JdeSession.prototype.login;
  const originalPrepare = LotPreparation.prototype.prepare;
  LotPreparation.prototype.prepare = async () => [];
  JdeSession.prototype.login = async function (session = 'primary') {
    if (session === 'third') throw new Error('Third login failed');
  };
  const holds = new HoldProcess(page);
  try {
    await holds.start(readSalesOrderTestData(), true);
    await holds.waitForPreparation();
    holds.getThirdSession().verifyClosed();
  } finally {
    await holds.close();
    JdeSession.prototype.login = originalLogin;
    LotPreparation.prototype.prepare = originalPrepare;
  }
});

for (const mode of ['parallel', 'failure', 'single', 'two', 'existing', 'startup-failure', 'adjustment-failure'] as const) {
  test(`starts a temporary third session only after three distinct new lots: ${mode}`, async ({ page }) => {
    const useThird = !['single', 'two', 'existing'].includes(mode);
    const originals = {
      login: JdeSession.prototype.login, read: LotAvailabilityCheck.prototype.readMany,
      close: LotAvailabilityCheck.prototype.close, remove: LotHoldRemoval.prototype.removeMany,
      navigate: FastpathPage.prototype.navigateTo,
      add: InventoryAdjustment.prototype.addMany,
    };
    const pages = new Map<string, Page>();
    const assignments = new Map<string, string[]>();
    const events: string[] = [];
    let releaseStock!: () => void, releaseThird!: () => void, releaseSecondary!: () => void, releaseAdjustment!: () => void;
    const stockGate = new Promise<void>(resolve => { releaseStock = resolve; });
    const thirdGate = new Promise<void>(resolve => { releaseThird = resolve; });
    const secondaryGate = new Promise<void>(resolve => { releaseSecondary = resolve; });
    const adjustmentGate = new Promise<void>(resolve => { releaseAdjustment = resolve; });
    JdeSession.prototype.login = async function (session = 'primary') {
      const target = (this as unknown as { page: Page }).page;
      pages.set(session, target); events.push(`login:${session}`);
      if (session === 'third' && mode === 'startup-failure') throw new Error('Third login failed');
      await target.setContent('<button id="drop_mainmenu">Menu</button><iframe name="e1menuAppIframe"></iframe>');
      await target.frames().find(frame => frame.name() === 'e1menuAppIframe')!.setContent(
        '<label>Hold Code<input></label><label>Branch/Plant<input></label>');
    };
    LotAvailabilityCheck.prototype.readMany = async function (requirements, onResult) {
      expect(events).not.toContain('stock:start'); // Exactly one inquiry pass.
      events.push('stock:start'); await stockGate;
      const results = requirements.map(requirement => {
        const result = { lotExists: mode === 'existing', locationExists: mode === 'existing',
          onHandQuantity: mode === 'existing' ? requirement.quantityRequired : '0', lotStatusCode: mode === 'existing' ? 'T' : '' };
        onResult?.(requirement, result);
        return result;
      });
      if (useThird) {
        await expect.poll(() => pages.has('third')).toBe(true);
        expect(events).not.toContain('stock:done');
      }
      events.push('stock:done');
      return results;
    };
    InventoryAdjustment.prototype.addMany = async function () {
      events.push('adjustment:start');
      await adjustmentGate;
      if (mode === 'adjustment-failure') throw new Error('Adjustment save failed');
      events.push('adjustment:done');
    };
    LotAvailabilityCheck.prototype.close = async function () { events.push('availability:close'); };
    LotHoldRemoval.prototype.removeMany = async function (requirements, onRemoved) {
      const target = (this as unknown as { page: Page }).page;
      const session = [...pages.entries()].find(([, candidate]) => candidate === target)?.[0];
      if (!session) throw new Error('Unknown hold-removal session');
      expect(events).toContain('stock:done');
      expect(assignments.has(session)).toBe(false);
      assignments.set(session, requirements.map(requirement => requirement.lotNumber));
      events.push(`holds:${session}:start`);
      if (session === 'third' && mode === 'failure') throw new Error('Third hold save failed');
      // One saved lot is usable while both sessions still have holds in progress.
      if ((mode === 'parallel' && session === 'third') || mode === 'existing') onRemoved?.(requirements[0]);
      await (session === 'third' ? thirdGate : secondaryGate);
      for (const requirement of requirements) onRemoved?.(requirement);
      events.push(`holds:${session}:done`);
    };
    FastpathPage.prototype.navigateTo = async function (application) {
      expect(application).toBe('P42090'); events.push('password:start');
    };
    const input = readSalesOrderTestData();
    const detail = input.details[0];
    input.details = [
      { ...detail, lineNo: 1, lotNumber: 'LOT1' },
      { ...detail, lineNo: 2, lotNumber: 'LOT1', location: 'OTHER.LOC' },
      ...(mode === 'single' ? [] : [
        { ...detail, lineNo: 3, lotNumber: 'LOT2' },
        ...(mode === 'two' ? [] : [{ ...detail, lineNo: 4, lotNumber: 'LOT3' }]),
      ]),
    ];
    const holds = new HoldProcess(page);
    try {
      await holds.start(input, true);
      await expect.poll(() => events.includes('stock:start')).toBe(true);
      expect(pages.has('third')).toBe(false);
      expect(assignments.size).toBe(0);
      releaseStock();
      let settled = false;
      const preparation = holds.waitForPreparation().then(() => { settled = true; return null; }, error => { settled = true; return error; });
      if (mode !== 'existing') {
        await expect.poll(() => events.includes('adjustment:start')).toBe(true);
        if (useThird) {
          await expect.poll(() => pages.has('third')).toBe(true);
          expect(new Set([...pages.values()].map(target => target.context())).size).toBe(3);
        } else expect(pages.has('third')).toBe(false);
        expect(assignments.size).toBe(0); // Login overlaps creation, holds wait for its save.
        releaseAdjustment();
      }
      if (mode === 'startup-failure' || mode === 'adjustment-failure') {
        expect(String(await preparation)).toContain(mode === 'startup-failure' ? 'Third login failed' : 'Adjustment save failed');
        expect(assignments.size).toBe(0);
        expect(events).not.toContain('password:start');
        expect(pages.get('third')!.isClosed()).toBe(true);
        holds.getThirdSession().verifyClosed();
        return;
      }
      await expect.poll(() => assignments.size).toBe(useThird ? 2 : 1);
      expect(assignments.get('third')).toEqual(useThird ? ['LOT1', 'LOT3'] : undefined);
      expect(assignments.get('secondary')).toEqual(useThird ? ['LOT2'] : mode === 'single' ? ['LOT1'] : mode === 'two' ? ['LOT1', 'LOT2'] : ['LOT1', 'LOT2', 'LOT3']);
      expect(events.indexOf('availability:close')).toBeLessThan(events.indexOf('holds:secondary:start'));
      const requirements = lotRequirements(input);
      const ready = new Set<string>();
      const lotWaits = requirements.map(requirement => holds.waitForLot(requirement).then(() => {
        ready.add(`${requirement.lotNumber}/${requirement.location}`);
        return null;
      }, error => error));
      if (mode === 'parallel' || mode === 'existing') {
        // Both locations and repeated lines for LOT1 share its successful hold save.
        await expect.poll(() => ready.size).toBe(2);
        expect([...ready].every(key => key.startsWith('LOT1/'))).toBe(true);
        expect(settled).toBe(false);
      }
      expect(events).not.toContain('password:start');
      releaseThird();
      if (useThird) {
        if (mode === 'parallel') await expect.poll(() => events.includes('holds:third:done')).toBe(true);
        await expect.poll(() => pages.get('third')!.isClosed()).toBe(true);
        expect(settled).toBe(false);
        expect(events).not.toContain('password:start');
      }
      releaseSecondary();
      const failure = await preparation;
      const lotFailures = await Promise.all(lotWaits);
      if (mode === 'failure') {
        expect(String(failure)).toContain('Third hold save failed');
        expect(events).toContain('holds:secondary:done');
        expect(events).not.toContain('password:start');
        expect(lotFailures.filter(Boolean).map(String)).toEqual(expect.arrayContaining(['Error: Third hold save failed']));
      } else {
        expect(failure).toBeNull();
        await holds.verifyReady();
        expect(events).toContain('password:start');
        if (useThird) expect(events.indexOf('password:start')).toBeGreaterThan(events.indexOf('holds:third:done'));
        expect(events.indexOf('password:start')).toBeGreaterThan(events.indexOf('holds:secondary:done'));
        expect(pages.has('third')).toBe(useThird);
        holds.getThirdSession().verifyClosed();
        expect(lotFailures).toEqual(requirements.map(() => null));
      }
    } finally {
      releaseStock(); releaseThird(); releaseSecondary(); releaseAdjustment();
      await holds.close();
      JdeSession.prototype.login = originals.login;
      LotAvailabilityCheck.prototype.readMany = originals.read;
      LotAvailabilityCheck.prototype.close = originals.close;
      LotHoldRemoval.prototype.removeMany = originals.remove;
      FastpathPage.prototype.navigateTo = originals.navigate;
      InventoryAdjustment.prototype.addMany = originals.add;
    }
  });
}
