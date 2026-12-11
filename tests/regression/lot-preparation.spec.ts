import { test, expect } from '@playwright/test';
import { LotPreparation, lotRequirements, normalizeLocation, quantityShortfall, type LotInventoryOperations } from '../../src/utils/LotPreparation';
import type { SalesOrderTestData } from '../../src/config/OTC/48.config';

function data(): SalesOrderTestData {
  return {
    testNo: '1', header: { branchPlant: '1501', soldTo: '1', shipTo: '2', customerPO: 'TEST', requestedDate: '12/08/2026' },
    details: [50, 25].map((quantity, index) => ({
      lineNo: index + 1, itemNumber: 'A11212R', quantityOrdered: String(quantity), unitOfMeasure: 'TN', location: 'PKG.COMP    .', lotNumber: '491181',
    })),
    loadBuild: { vehicleType: 'VEHICLE', modeOfTransport: 'HOP', carrierNumber: '300005' }, others: [],
  };
}

for (const existingStock of [false, true]) {
  test(`prepares total demand for eight orders in one inquiry pass and one adjustment batch: existing=${existingStock}`, async () => {
    const orders = Array.from({ length: 8 }, (_, index) => {
      const order = data();
      order.testNo = String(index + 1);
      const lines = index === 0 ? [['100', '50'], ['101', '25'], ['102', '10']]
        : index === 1 ? [['100', '50'], ['101', '25']] : [['101', '25']];
      order.details = lines.map(([lotNumber, quantityOrdered], line) => ({ ...order.details[0], lineNo: line + 1, lotNumber, quantityOrdered }));
      return order;
    });
    const calls: string[] = [];
    const results = await new LotPreparation({
      async readOnHand(requirements) {
        calls.push('read');
        expect(requirements.map(r => [r.lotNumber, r.quantityRequired])).toEqual([['100', '100'], ['101', '200'], ['102', '10']]);
        return requirements.map((_, index) => ({ lotExists: true, locationExists: true, lotStatusCode: '',
          onHandQuantity: existingStock ? ['40', '125', '15'][index] : '0' }));
      },
      async addQuantities(additions) {
        calls.push('adjust');
        expect(additions.map(a => [a.requirement.lotNumber, a.quantity])).toEqual(existingStock
          ? [['100', '60'], ['101', '75']] : [['100', '100'], ['101', '200'], ['102', '10']]);
      },
      async removeLotHolds() { throw new Error('Existing unheld lots need no hold removal.'); },
    }).prepare(orders);
    expect(calls).toEqual(['read', 'adjust']);
    expect(results.map(r => r.onHandQuantity)).toEqual(['100', '200', existingStock ? '15' : '10']);
  });
}

test('aggregates repeated lines and respects formatted location segments', () => {
  const input = data(); input.details[1].location = 'PKG.COMP';
  expect(lotRequirements(input)).toHaveLength(1);
  expect(lotRequirements(input)[0].quantityRequired).toBe('75');
  expect(normalizeLocation('PKG.COMP    .')).toBe('PKG.COMP');
  expect(normalizeLocation('PKGCOMP')).not.toBe(normalizeLocation('PKG.COMP'));
});

test('calculates precise shortfalls and accepts equality without an adjustment', () => {
  expect(quantityShortfall('75', '75')).toBe('0');
  expect(quantityShortfall('75', '22.36')).toBe('52.64');
  expect(quantityShortfall('0.3', '0.1')).toBe('0.2');
  expect(quantityShortfall('75', '-5')).toBe('80');
  expect(quantityShortfall('75', '1,000.00')).toBe('0');
});

for (const situation of ['sufficient', 'missing-lot', 'short-stock', 'other-location', 'held-sufficient', 'held-short-stock'] as const) {
  test(`prepares ${situation} with the required adjustment and hold behavior`, async () => {
    let adjusted = false; let unheld = false;
    const additions: string[] = [];
    let releases = 0, queries = 0;
    const result = await new LotPreparation({
      async readOnHand(requirements) {
        queries++;
        if (adjusted || unheld) return requirements.map(() => ({ lotExists: true, locationExists: true, lotStatusCode: '', onHandQuantity: situation === 'missing-lot' && !unheld ? '0' : '75' }));
        return requirements.map(() => ({
          lotExists: situation !== 'missing-lot', locationExists: situation !== 'missing-lot' && situation !== 'other-location',
          lotStatusCode: situation.startsWith('held-') ? 'T' : '', onHandQuantity: ['sufficient', 'held-sufficient'].includes(situation) ? '75' : ['short-stock', 'held-short-stock'].includes(situation) ? '22.36' : '0',
        }));
      },
      async addQuantities(batch) { additions.push(...batch.map(entry => entry.quantity)); adjusted = true; },
      async removeLotHolds(batch) { releases += batch.length; unheld = true; },
    }).prepare(data());
    expect(queries).toBe(1);
    expect(additions).toEqual(['sufficient', 'held-sufficient'].includes(situation) ? [] : [['short-stock', 'held-short-stock'].includes(situation) ? '52.64' : '75']);
    expect(releases).toBe(situation === 'missing-lot' || situation.startsWith('held-') ? 1 : 0);
    expect(result[0].onHandQuantity).toBe('75');
    expect(result[0].lotStatusCode).toBe('');
    expect(result[0].holdRemoved).toBe(releases === 1);
  });
}

test('uses acknowledged additions without a second stock inquiry or adjustment', async () => {
  let adjustments = 0, queries = 0;
  const result = await new LotPreparation({
    async readOnHand(requirements) { queries++; return requirements.map(() => ({ lotExists: true, locationExists: true, lotStatusCode: '', onHandQuantity: '1' })); },
    async addQuantities() { adjustments++; },
    async removeLotHolds() { throw new Error('Existing lots must not be unheld'); },
  }).prepare(data());
  expect(adjustments).toBe(1);
  expect(queries).toBe(1);
  expect(result[0]).toMatchObject({ quantityAdded: '74', onHandQuantity: '75' });
});

test('publishes sufficient unheld stock before other adjustments and publishes added stock only after save', async () => {
  const input = data(); input.details[1].lotNumber = 'SECOND';
  let releaseAdjustment!: () => void;
  const adjustment = new Promise<void>(resolve => { releaseAdjustment = resolve; });
  const ready: { lot: string; onHand: string }[] = [];
  const preparation = new LotPreparation({
    async readOnHand(requirements) {
      return requirements.map((requirement, index) => ({ lotExists: true, locationExists: true,
        lotStatusCode: '', onHandQuantity: index === 0 ? requirement.quantityRequired : '0' }));
    },
    async addQuantities() { await adjustment; },
    async removeLotHolds() { throw new Error('No held lots'); },
  }, result => { ready.push({ lot: result.lotNumber, onHand: result.onHandQuantity }); }).prepare(input);
  await expect.poll(() => ready.length).toBe(1);
  expect(ready).toEqual([{ lot: '491181', onHand: '50' }]);
  releaseAdjustment();
  await preparation;
  expect(ready).toEqual([{ lot: '491181', onHand: '50' }, { lot: 'SECOND', onHand: '25' }]);
});

test('publishes only acknowledged holds when a later hold save fails', async () => {
  const input = data(); input.details[1].lotNumber = 'SECOND';
  const ready: string[] = [];
  const preparation = new LotPreparation({
    async readOnHand(requirements) {
      return requirements.map(requirement => ({ lotExists: true, locationExists: true,
        lotStatusCode: 'T', onHandQuantity: requirement.quantityRequired }));
    },
    async addQuantities() { throw new Error('Sufficient stock'); },
    async removeLotHolds(requirements, onRemoved) {
      onRemoved?.(requirements[0]);
      throw new Error('Second hold save failed');
    },
  }, result => { ready.push(result.lotNumber); }).prepare(input);
  await expect(preparation).rejects.toThrow('Second hold save failed');
  expect(ready).toEqual(['491181']);
});

test('checks every lot once before one adjustment batch and one hold batch', async () => {
  const input = data(); input.details[1].lotNumber = 'OTHERLOT';
  const added = new Set<string>(); const released = new Set<string>();
  const events: string[] = [];
  const operations: LotInventoryOperations = {
    async readOnHand(requirements) {
      events.push(`read:${requirements.map(req => req.lotNumber).join(',')}`);
      return requirements.map(req => ({ lotExists: added.has(req.lotNumber), locationExists: added.has(req.lotNumber), lotStatusCode: '', onHandQuantity: released.has(req.lotNumber) ? req.quantityRequired : '0' }));
    },
    async addQuantities(batch) {
      events.push(`add:${batch.map(entry => `${entry.requirement.lotNumber}=${entry.quantity}`).join(',')}`);
      for (const { requirement } of batch) added.add(requirement.lotNumber);
    },
    async removeLotHolds(requirements) {
      events.push(`release:${requirements.map(req => req.lotNumber).join(',')}`);
      for (const req of requirements) released.add(req.lotNumber);
    },
  };
  await new LotPreparation(operations).prepare(input);
  expect(events).toEqual(['read:491181,OTHERLOT', 'add:491181=50,OTHERLOT=25', 'release:491181,OTHERLOT']);
});

test('fails preparation when new-lot hold removal fails', async () => {
  await expect(new LotPreparation({
    async readOnHand(requirements) { return requirements.map(() => ({ lotExists: false, locationExists: false, lotStatusCode: '', onHandQuantity: '0' })); },
    async addQuantities() {},
    async removeLotHolds() { throw new Error('Hold removal failed'); },
  }).prepare(data())).rejects.toThrow('Hold removal failed');
});

test('rejects mixed U/M for the same lot before inventory actions', () => {
  const input = data(); input.details[1].unitOfMeasure = 'LB';
  expect(() => lotRequirements(input)).toThrow('mixed U/M');
});

test('removes a new-lot hold once when the same new lot needs stock at two locations', async () => {
  const input = data(); input.details[1].location = 'OTHER.LOC';
  const added = new Set<string>(); let releases = 0;
  const result = await new LotPreparation({
    async readOnHand(requirements) { return requirements.map(req => {
      const ready = added.has(req.location);
      return { lotExists: ready, locationExists: ready, lotStatusCode: '', onHandQuantity: ready ? req.quantityRequired : '0' };
    }); },
    async addQuantities(batch) { for (const { requirement } of batch) added.add(requirement.location); },
    async removeLotHolds(batch) { releases += batch.length; },
  }).prepare(input);
  expect(releases).toBe(1);
  expect(result.map(lot => lot.created)).toEqual([true, false]);
});

test('does not adjust earlier lots when a later initial On Hand result is invalid', async () => {
  const input = data(); input.details[1].lotNumber = 'OTHERLOT';
  let adjustments = 0;
  await expect(new LotPreparation({
    async readOnHand() { return [
      { lotExists: true, locationExists: true, lotStatusCode: '', onHandQuantity: '0' },
      { lotExists: true, locationExists: true, lotStatusCode: '', onHandQuantity: 'INVALID' },
    ]; },
    async addQuantities() { adjustments++; },
    async removeLotHolds() { throw new Error('No holds should be changed'); },
  }).prepare(input)).rejects.toThrow('Invalid quantity');
  expect(adjustments).toBe(0);
});

test('does not retry a partially submitted adjustment batch or continue to holds', async () => {
  const input = data(); input.details[1].lotNumber = 'OTHERLOT';
  let adjustments = 0, queries = 0;
  await expect(new LotPreparation({
    async readOnHand(requirements) { queries++; return requirements.map(() => ({ lotExists: false, locationExists: false, lotStatusCode: '', onHandQuantity: '0' })); },
    async addQuantities() { adjustments++; throw new Error('Second save result is uncertain'); },
    async removeLotHolds() { throw new Error('No holds should be changed'); },
  }).prepare(input)).rejects.toThrow('Second save result is uncertain');
  expect(adjustments).toBe(1);
  expect(queries).toBe(1);
});

test('propagates a failed hold save without rereading availability or repeating removal', async () => {
  let queries = 0, removals = 0;
  await expect(new LotPreparation({
    async readOnHand(requirements) {
      queries++;
      return requirements.map(() => ({ lotExists: true, locationExists: true, onHandQuantity: '75', lotStatusCode: 'T' }));
    },
    async addQuantities() { throw new Error('Sufficient stock must not be adjusted'); },
    async removeLotHolds() { removals++; throw new Error('Hold save failed'); },
  }).prepare(data())).rejects.toThrow('Hold save failed');
  expect(removals).toBe(1);
  expect(queries).toBe(1);
});

test('releases an existing held lot once across locations and skips an unheld lot', async () => {
  const input = data(); input.details[1].location = 'OTHER.LOC';
  input.details.push({ ...input.details[0], lineNo: 3, lotNumber: 'UNHELD', quantityOrdered: '10' });
  let unheld = false, removals = 0, queries = 0;
  const result = await new LotPreparation({
    async readOnHand(requirements) {
      queries++;
      return requirements.map(req => ({ lotExists: true, locationExists: true, onHandQuantity: '100',
        lotStatusCode: req.lotNumber === '491181' && !unheld ? ' T ' : '  ' }));
    },
    async addQuantities() { throw new Error('Sufficient stock must not be adjusted'); },
    async removeLotHolds(requirements) {
      removals++;
      expect(requirements).toHaveLength(1);
      expect(requirements[0].lotNumber).toBe('491181');
      unheld = true;
    },
  }).prepare(input);
  expect(removals).toBe(1);
  expect(queries).toBe(1);
  expect(result.map(lot => lot.holdRemoved)).toEqual([true, true, false]);
  expect(result.every(lot => !lot.created && lot.lotStatusCode === '')).toBe(true);
});
