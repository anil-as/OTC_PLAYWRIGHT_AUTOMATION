// File role: Verifies simulated OTC workflow behavior in lot_preparation.spec.ts.

import { test, expect } from '@playwright/test';
import { LotPreparation, lot_requirements, normalize_location, quantity_shortfall, type LotInventoryOperations } from '../../src/utils/lot_preparation';
import type { SalesOrderTestData } from '../../src/config/otc/48.config';

function data(): SalesOrderTestData {
  return {
    test_no: '1', header: { branch_plant: '1501', sold_to: '1', ship_to: '2', customer_po: 'TEST', requested_date: '12/08/2026' },
    details: [50, 25].map((quantity, index) => ({
      line_no: index + 1, item_number: 'A11212R', quantity_ordered: String(quantity), unit_of_measure: 'TN', location: 'PKG.COMP    .', lot_number: '491181',
    })),
    load_build: { vehicle_type: 'VEHICLE', mode_of_transport: 'HOP', carrier_number: '300005' }, others: [],
  };
}

for (const existing_stock of [false, true]) {
  test(`prepares total demand for eight orders in one inquiry pass and one adjustment batch: existing=${existing_stock}`, async () => {
    const orders = Array.from({ length: 8 }, (_, index) => {
      const order = data();
      order.test_no = String(index + 1);
      const lines = index === 0 ? [['100', '50'], ['101', '25'], ['102', '10']]
        : index === 1 ? [['100', '50'], ['101', '25']] : [['101', '25']];
      order.details = lines.map(([lot_number, quantity_ordered], line) => ({ ...order.details[0], line_no: line + 1, lot_number: lot_number, quantity_ordered: quantity_ordered }));
      return order;
    });
    const calls: string[] = [];
    const results = await new LotPreparation({
      async read_on_hand(requirements) {
        calls.push('read');
        expect(requirements.map(r => [r.lot_number, r.quantity_required])).toEqual([['100', '100'], ['101', '200'], ['102', '10']]);
        return requirements.map((_, index) => ({ lot_exists: true, location_exists: true, lot_status_code: '',
          on_hand_quantity: existing_stock ? ['40', '125', '15'][index] : '0' }));
      },
      async add_quantities(additions) {
        calls.push('adjust');
        expect(additions.map(a => [a.requirement.lot_number, a.quantity])).toEqual(existing_stock
          ? [['100', '60'], ['101', '75']] : [['100', '100'], ['101', '200'], ['102', '10']]);
      },
      async remove_lot_holds() { throw new Error('Existing unheld lots need no hold removal.'); },
    }).prepare(orders);
    expect(calls).toEqual(['read', 'adjust']);
    expect(results.map(r => r.on_hand_quantity)).toEqual(['100', '200', existing_stock ? '15' : '10']);
  });
}

test('aggregates repeated lines and respects formatted location segments', () => {
  const input = data(); input.details[1].location = 'PKG.COMP';
  expect(lot_requirements(input)).toHaveLength(1);
  expect(lot_requirements(input)[0].quantity_required).toBe('75');
  expect(normalize_location('PKG.COMP    .')).toBe('PKG.COMP');
  expect(normalize_location('PKGCOMP')).not.toBe(normalize_location('PKG.COMP'));
});

test('calculates precise shortfalls and accepts equality without an adjustment', () => {
  expect(quantity_shortfall('75', '75')).toBe('0');
  expect(quantity_shortfall('75', '22.36')).toBe('52.64');
  expect(quantity_shortfall('0.3', '0.1')).toBe('0.2');
  expect(quantity_shortfall('75', '-5')).toBe('80');
  expect(quantity_shortfall('75', '1,000.00')).toBe('0');
});

for (const situation of ['sufficient', 'missing-lot', 'short-stock', 'other-location', 'held-sufficient', 'held-short-stock'] as const) {
  test(`prepares ${situation} with the required adjustment and hold behavior`, async () => {
    let adjusted = false; let unheld = false;
    const additions: string[] = [];
    let releases = 0, queries = 0;
    const result = await new LotPreparation({
      async read_on_hand(requirements) {
        queries++;
        if (adjusted || unheld) return requirements.map(() => ({ lot_exists: true, location_exists: true, lot_status_code: '', on_hand_quantity: situation === 'missing-lot' && !unheld ? '0' : '75' }));
        return requirements.map(() => ({
          lot_exists: situation !== 'missing-lot', location_exists: situation !== 'missing-lot' && situation !== 'other-location',
          lot_status_code: situation.startsWith('held-') ? 'T' : '', on_hand_quantity: ['sufficient', 'held-sufficient'].includes(situation) ? '75' : ['short-stock', 'held-short-stock'].includes(situation) ? '22.36' : '0',
        }));
      },
      async add_quantities(batch) { additions.push(...batch.map(entry => entry.quantity)); adjusted = true; },
      async remove_lot_holds(batch) { releases += batch.length; unheld = true; },
    }).prepare(data());
    expect(queries).toBe(1);
    expect(additions).toEqual(['sufficient', 'held-sufficient'].includes(situation) ? [] : [['short-stock', 'held-short-stock'].includes(situation) ? '52.64' : '75']);
    expect(releases).toBe(situation === 'missing-lot' || situation.startsWith('held-') ? 1 : 0);
    expect(result[0].on_hand_quantity).toBe('75');
    expect(result[0].lot_status_code).toBe('');
    expect(result[0].hold_removed).toBe(releases === 1);
  });
}

test('uses acknowledged additions without a second stock inquiry or adjustment', async () => {
  let adjustments = 0, queries = 0;
  const result = await new LotPreparation({
    async read_on_hand(requirements) { queries++; return requirements.map(() => ({ lot_exists: true, location_exists: true, lot_status_code: '', on_hand_quantity: '1' })); },
    async add_quantities() { adjustments++; },
    async remove_lot_holds() { throw new Error('Existing lots must not be unheld'); },
  }).prepare(data());
  expect(adjustments).toBe(1);
  expect(queries).toBe(1);
  expect(result[0]).toMatchObject({ quantity_added: '74', on_hand_quantity: '75' });
});

test('publishes sufficient unheld stock before other adjustments and publishes added stock only after save', async () => {
  const input = data(); input.details[1].lot_number = 'SECOND';
  let release_adjustment!: () => void;
  const adjustment = new Promise<void>(resolve => { release_adjustment = resolve; });
  const ready: { lot: string; on_hand: string }[] = [];
  const preparation = new LotPreparation({
    async read_on_hand(requirements) {
      return requirements.map((requirement, index) => ({ lot_exists: true, location_exists: true,
        lot_status_code: '', on_hand_quantity: index === 0 ? requirement.quantity_required : '0' }));
    },
    async add_quantities() { await adjustment; },
    async remove_lot_holds() { throw new Error('No held lots'); },
  }, result => { ready.push({ lot: result.lot_number, on_hand: result.on_hand_quantity }); }).prepare(input);
  await expect.poll(() => ready.length).toBe(1);
  expect(ready).toEqual([{ lot: '491181', on_hand: '50' }]);
  release_adjustment();
  await preparation;
  expect(ready).toEqual([{ lot: '491181', on_hand: '50' }, { lot: 'SECOND', on_hand: '25' }]);
});

test('publishes only acknowledged holds when a later hold save fails', async () => {
  const input = data(); input.details[1].lot_number = 'SECOND';
  const ready: string[] = [];
  const preparation = new LotPreparation({
    async read_on_hand(requirements) {
      return requirements.map(requirement => ({ lot_exists: true, location_exists: true,
        lot_status_code: 'T', on_hand_quantity: requirement.quantity_required }));
    },
    async add_quantities() { throw new Error('Sufficient stock'); },
    async remove_lot_holds(requirements, on_removed) {
      on_removed?.(requirements[0]);
      throw new Error('Second hold save failed');
    },
  }, result => { ready.push(result.lot_number); }).prepare(input);
  await expect(preparation).rejects.toThrow('Second hold save failed');
  expect(ready).toEqual(['491181']);
});

test('checks every lot once before one adjustment batch and one hold batch', async () => {
  const input = data(); input.details[1].lot_number = 'OTHERLOT';
  const added = new Set<string>(); const released = new Set<string>();
  const events: string[] = [];
  const operations: LotInventoryOperations = {
    async read_on_hand(requirements) {
      events.push(`read:${requirements.map(req => req.lot_number).join(',')}`);
      return requirements.map(req => ({ lot_exists: added.has(req.lot_number), location_exists: added.has(req.lot_number), lot_status_code: '', on_hand_quantity: released.has(req.lot_number) ? req.quantity_required : '0' }));
    },
    async add_quantities(batch) {
      events.push(`add:${batch.map(entry => `${entry.requirement.lot_number}=${entry.quantity}`).join(',')}`);
      for (const { requirement } of batch) added.add(requirement.lot_number);
    },
    async remove_lot_holds(requirements) {
      events.push(`release:${requirements.map(req => req.lot_number).join(',')}`);
      for (const req of requirements) released.add(req.lot_number);
    },
  };
  await new LotPreparation(operations).prepare(input);
  expect(events).toEqual(['read:491181,OTHERLOT', 'add:491181=50,OTHERLOT=25', 'release:491181,OTHERLOT']);
});

test('fails preparation when new-lot hold removal fails', async () => {
  await expect(new LotPreparation({
    async read_on_hand(requirements) { return requirements.map(() => ({ lot_exists: false, location_exists: false, lot_status_code: '', on_hand_quantity: '0' })); },
    async add_quantities() {},
    async remove_lot_holds() { throw new Error('Hold removal failed'); },
  }).prepare(data())).rejects.toThrow('Hold removal failed');
});

test('rejects mixed U/M for the same lot before inventory actions', () => {
  const input = data(); input.details[1].unit_of_measure = 'LB';
  expect(() => lot_requirements(input)).toThrow('mixed U/M');
});

test('removes a new-lot hold once when the same new lot needs stock at two locations', async () => {
  const input = data(); input.details[1].location = 'OTHER.LOC';
  const added = new Set<string>(); let releases = 0;
  const result = await new LotPreparation({
    async read_on_hand(requirements) { return requirements.map(req => {
      const ready = added.has(req.location);
      return { lot_exists: ready, location_exists: ready, lot_status_code: '', on_hand_quantity: ready ? req.quantity_required : '0' };
    }); },
    async add_quantities(batch) { for (const { requirement } of batch) added.add(requirement.location); },
    async remove_lot_holds(batch) { releases += batch.length; },
  }).prepare(input);
  expect(releases).toBe(1);
  expect(result.map(lot => lot.created)).toEqual([true, false]);
});

test('does not adjust earlier lots when a later initial On Hand result is invalid', async () => {
  const input = data(); input.details[1].lot_number = 'OTHERLOT';
  let adjustments = 0;
  await expect(new LotPreparation({
    async read_on_hand() { return [
      { lot_exists: true, location_exists: true, lot_status_code: '', on_hand_quantity: '0' },
      { lot_exists: true, location_exists: true, lot_status_code: '', on_hand_quantity: 'INVALID' },
    ]; },
    async add_quantities() { adjustments++; },
    async remove_lot_holds() { throw new Error('No holds should be changed'); },
  }).prepare(input)).rejects.toThrow('Invalid quantity');
  expect(adjustments).toBe(0);
});

test('does not retry a partially submitted adjustment batch or continue to holds', async () => {
  const input = data(); input.details[1].lot_number = 'OTHERLOT';
  let adjustments = 0, queries = 0;
  await expect(new LotPreparation({
    async read_on_hand(requirements) { queries++; return requirements.map(() => ({ lot_exists: false, location_exists: false, lot_status_code: '', on_hand_quantity: '0' })); },
    async add_quantities() { adjustments++; throw new Error('Second save result is uncertain'); },
    async remove_lot_holds() { throw new Error('No holds should be changed'); },
  }).prepare(input)).rejects.toThrow('Second save result is uncertain');
  expect(adjustments).toBe(1);
  expect(queries).toBe(1);
});

test('propagates a failed hold save without rereading availability or repeating removal', async () => {
  let queries = 0, removals = 0;
  await expect(new LotPreparation({
    async read_on_hand(requirements) {
      queries++;
      return requirements.map(() => ({ lot_exists: true, location_exists: true, on_hand_quantity: '75', lot_status_code: 'T' }));
    },
    async add_quantities() { throw new Error('Sufficient stock must not be adjusted'); },
    async remove_lot_holds() { removals++; throw new Error('Hold save failed'); },
  }).prepare(data())).rejects.toThrow('Hold save failed');
  expect(removals).toBe(1);
  expect(queries).toBe(1);
});

test('releases an existing held lot once across locations and skips an unheld lot', async () => {
  const input = data(); input.details[1].location = 'OTHER.LOC';
  input.details.push({ ...input.details[0], line_no: 3, lot_number: 'UNHELD', quantity_ordered: '10' });
  let unheld = false, removals = 0, queries = 0;
  const result = await new LotPreparation({
    async read_on_hand(requirements) {
      queries++;
      return requirements.map(req => ({ lot_exists: true, location_exists: true, on_hand_quantity: '100',
        lot_status_code: req.lot_number === '491181' && !unheld ? ' T ' : '  ' }));
    },
    async add_quantities() { throw new Error('Sufficient stock must not be adjusted'); },
    async remove_lot_holds(requirements) {
      removals++;
      expect(requirements).toHaveLength(1);
      expect(requirements[0].lot_number).toBe('491181');
      unheld = true;
    },
  }).prepare(input);
  expect(removals).toBe(1);
  expect(queries).toBe(1);
  expect(result.map(lot => lot.hold_removed)).toEqual([true, true, false]);
  expect(result.every(lot => !lot.created && lot.lot_status_code === '')).toBe(true);
});
