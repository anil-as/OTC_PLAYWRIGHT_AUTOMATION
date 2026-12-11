import type { SalesOrderTestData } from '../config/OTC/48.config';

export interface LotRequirement {
  itemNumber: string;
  branchPlant: string;
  location: string;
  lotNumber: string;
  unitOfMeasure: string;
  quantityRequired: string;
}

export interface LotAvailability {
  lotExists: boolean;
  locationExists: boolean;
  lotStatusCode: string;
  onHandQuantity: string;
}

export interface LotPreparationResult extends LotRequirement {
  created: boolean;
  holdRemoved: boolean;
  lotStatusCode: string;
  quantityAdded: string;
  /** Initial On Hand plus acknowledged additions; no second inventory inquiry. */
  onHandQuantity: string;
}

export interface LotInventoryOperations {
  readOnHand(requirements: readonly LotRequirement[]): Promise<LotAvailability[]>;
  addQuantities(additions: readonly InventoryAddition[]): Promise<void>;
  removeLotHolds(requirements: readonly LotRequirement[], onRemoved?: (requirement: LotRequirement) => void): Promise<void>;
}

export interface InventoryAddition {
  requirement: LotRequirement;
  quantity: string;
}

/** Ignore padding and empty trailing JDE location segments, preserving meaningful dots. */
export function normalizeLocation(value: string): string {
  return value.split('.').map(segment => segment.trim()).filter(Boolean).join('.');
}

/** Identity for aggregated sales demand; quantity is deliberately excluded. */
export function lotRequirementKey(requirement: LotRequirement): string {
  return JSON.stringify([requirement.itemNumber.trim(), requirement.branchPlant.trim(),
    normalizeLocation(requirement.location), requirement.lotNumber.trim(), requirement.unitOfMeasure.trim()]);
}

type Decimal = { value: bigint; scale: number };

function decimal(value: string): Decimal {
  const cleaned = value.trim().replace(/,/g, '');
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) throw new Error(`Invalid quantity "${value}".`);
  const scale = cleaned.split('.')[1]?.length || 0;
  return { value: BigInt(cleaned.replace('.', '')), scale };
}

function format(value: bigint, scale: number): string {
  const sign = value < 0n ? '-' : '';
  const digits = (value < 0n ? -value : value).toString().padStart(scale + 1, '0');
  if (!scale) return sign + digits;
  return sign + `${digits.slice(0, -scale)}.${digits.slice(-scale)}`.replace(/\.?0+$/, '');
}

function combine(left: string, right: string, subtract: boolean): string {
  const a = decimal(left), b = decimal(right);
  const scale = Math.max(a.scale, b.scale);
  const first = a.value * 10n ** BigInt(scale - a.scale);
  const second = b.value * 10n ** BigInt(scale - b.scale);
  return format(subtract ? first - second : first + second, scale);
}

export function quantityShortfall(required: string, onHand: string): string {
  const difference = combine(required, onHand, true);
  return decimal(difference).value > 0n ? difference : '0';
}

/** Sum repeated sales lines before any stock check or inventory adjustment. */
export function lotRequirements(data: SalesOrderTestData | readonly SalesOrderTestData[]): LotRequirement[] {
  const grouped = new Map<string, LotRequirement>();
  const units = new Map<string, string>();
  const orders = 'details' in data ? [data] : data;
  for (const order of orders) {
    for (const detail of order.details) {
      const entry: LotRequirement = {
        itemNumber: detail.itemNumber.trim(), branchPlant: order.header.branchPlant.trim(),
        location: detail.location.trim(), lotNumber: detail.lotNumber.trim(),
        unitOfMeasure: detail.unitOfMeasure.trim(), quantityRequired: detail.quantityOrdered.trim(),
      };
      if (Object.values(entry).some(value => !value) || decimal(entry.quantityRequired).value <= 0n) {
        throw new Error(`Detail line ${detail.lineNo} requires item, branch, location, lot, U/M and positive quantity.`);
      }
      const inventoryKey = JSON.stringify([entry.itemNumber, entry.branchPlant, normalizeLocation(entry.location), entry.lotNumber]);
      if (units.has(inventoryKey) && units.get(inventoryKey) !== entry.unitOfMeasure) {
        throw new Error(`Item ${entry.itemNumber}, lot ${entry.lotNumber} has mixed U/M; convert the Excel quantities to one unit before preparation.`);
      }
      units.set(inventoryKey, entry.unitOfMeasure);
      const prior = grouped.get(inventoryKey);
      if (prior) prior.quantityRequired = combine(prior.quantityRequired, entry.quantityRequired, false);
      else grouped.set(inventoryKey, entry);
    }
  }
  if (!grouped.size) throw new Error('At least one sales detail is required for lot preparation.');
  return [...grouped.values()];
}

/** Process every sales line in batches while its corresponding JDE application is open. */
export class LotPreparation {
  constructor(private readonly inventory: LotInventoryOperations, private readonly onReady?: (result: LotPreparationResult) => void) {}

  async prepare(data: SalesOrderTestData | readonly SalesOrderTestData[]): Promise<LotPreparationResult[]> {
    const results: LotPreparationResult[] = [];
    const knownLots = new Set<string>();
    const requirements = lotRequirements(data);
    console.info(`[Lot Preparation] Combined demand for ${'details' in data ? 1 : data.length} selected test case(s); ${requirements.length} unique item/branch/lot/location/UOM requirement(s). One availability pass follows.`);
    console.table(requirements);
    const initial = await this.inventory.readOnHand(requirements);
    if (initial.length !== requirements.length) throw new Error('Incomplete initial On Hand results; no inventory adjustments submitted.');
    const additions: InventoryAddition[] = [];
    const heldLots = new Map<string, LotRequirement>();
    for (const [index, requirement] of requirements.entries()) {
      const before = initial[index];
      const onHand = before.locationExists ? before.onHandQuantity : '0';
      const shortfall = quantityShortfall(requirement.quantityRequired, onHand);
      if (!before.lotExists && before.locationExists) throw new Error('Inconsistent lot availability result.');
      const lotKey = JSON.stringify([requirement.itemNumber, requirement.branchPlant, requirement.lotNumber]);
      const created = !before.lotExists && !knownLots.has(lotKey);
      if (shortfall !== '0') {
        additions.push({ requirement, quantity: shortfall });
        knownLots.add(lotKey);
      }
      // Existing lots can have sufficient stock while still carrying a hold (e.g. T).
      // Newly created lots retain their startup hold-removal step as well.
      if (created || before.lotStatusCode.trim()) heldLots.set(lotKey, requirement);
      results.push({ ...requirement, created, holdRemoved: false, lotStatusCode: before.lotStatusCode.trim(), quantityAdded: shortfall, onHandQuantity: onHand });
    }
    console.info('[Lot Preparation] Initial On Hand compared with total demand. Add only the shortfall; preparation results are not a fresh stock measurement.');
    console.table(results.map(result => ({
      itemNumber: result.itemNumber, branchPlant: result.branchPlant, lotNumber: result.lotNumber,
      location: result.location, unitOfMeasure: result.unitOfMeasure,
      totalRequired: result.quantityRequired, initialOnHand: result.onHandQuantity, quantityToAdd: result.quantityAdded,
    })));
    // Finish the full stock inquiry before switching to adjustments. Never retry
    // a batch after an uncertain save: earlier entries may already be committed.
    // Sufficient On Hand alone does not make a held lot ready for sales entry.
    const published = new Set<LotPreparationResult>();
    const publish = (result: LotPreparationResult) => {
      if (published.has(result)) return;
      published.add(result);
      this.onReady?.({ ...result });
    };
    const lotKey = (requirement: LotRequirement) => JSON.stringify([requirement.itemNumber, requirement.branchPlant, requirement.lotNumber]);
    // Sufficient, unheld lots can be used while other lots still need inventory work.
    for (const result of results) {
      if (result.quantityAdded === '0' && !heldLots.has(lotKey(result))) publish(result);
    }
    if (additions.length) await this.inventory.addQuantities(additions);
    // Report the initial stock plus successful saves. Do not reopen P41202 or
    // the lot master to reread records after preparation has completed.
    for (const result of results) {
      result.onHandQuantity = combine(result.onHandQuantity, result.quantityAdded, false);
      if (!heldLots.has(lotKey(result))) publish(result);
    }
    const removed = (requirement: LotRequirement) => {
      for (const result of results.filter(result => lotKey(result) === lotKey(requirement))) {
        result.holdRemoved = true;
        result.lotStatusCode = '';
        publish(result);
      }
    };
    if (heldLots.size) {
      await this.inventory.removeLotHolds([...heldLots.values()], removed);
      // Support batch-only implementations; real JDE saves notify each lot immediately.
      for (const requirement of heldLots.values()) removed(requirement);
    }
    return results;
  }
}
