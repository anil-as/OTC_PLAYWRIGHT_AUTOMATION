// File role: Provides shared workflow utility behavior in lot_preparation.ts.

import type { SalesOrderTestData } from '../config/otc/48.config';

export interface LotRequirement {
  item_number: string;
  branch_plant: string;
  location: string;
  lot_number: string;
  unit_of_measure: string;
  quantity_required: string;
}

export interface LotAvailability {
  lot_exists: boolean;
  location_exists: boolean;
  lot_status_code: string;
  on_hand_quantity: string;
}

export interface LotPreparationResult extends LotRequirement {
  created: boolean;
  hold_removed: boolean;
  lot_status_code: string;
  quantity_added: string;
  /** Initial On Hand plus acknowledged additions; no second inventory inquiry. */
  on_hand_quantity: string;
}

export interface LotInventoryOperations {
  read_on_hand(requirements: readonly LotRequirement[]): Promise<LotAvailability[]>;
  add_quantities(additions: readonly InventoryAddition[]): Promise<void>;
  remove_lot_holds(requirements: readonly LotRequirement[], on_removed?: (requirement: LotRequirement) => void): Promise<void>;
}

export interface InventoryAddition {
  requirement: LotRequirement;
  quantity: string;
}

/** Ignore padding and empty trailing JDE location segments, preserving meaningful dots. */
export function normalize_location(value: string): string {
  return value.split('.').map(segment => segment.trim()).filter(Boolean).join('.');
}

/** Identity for aggregated sales demand; quantity is deliberately excluded. */
export function lot_requirement_key(requirement: LotRequirement): string {
  return JSON.stringify([requirement.item_number.trim(), requirement.branch_plant.trim(),
    normalize_location(requirement.location), requirement.lot_number.trim(), requirement.unit_of_measure.trim()]);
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

/** Return the positive demand deficit using decimal arithmetic; sufficient stock yields zero. */
export function quantity_shortfall(required: string, on_hand: string): string {
  const difference = combine(required, on_hand, true);
  return decimal(difference).value > 0n ? difference : '0';
}

/** Sum repeated sales lines before any stock check or inventory adjustment. */
export function lot_requirements(data: SalesOrderTestData | readonly SalesOrderTestData[]): LotRequirement[] {
  const grouped = new Map<string, LotRequirement>();
  const units = new Map<string, string>();
  const orders = 'details' in data ? [data] : data;
  for (const order of orders) {
    for (const detail of order.details) {
      const entry: LotRequirement = {
        item_number: detail.item_number.trim(), branch_plant: order.header.branch_plant.trim(),
        location: detail.location.trim(), lot_number: detail.lot_number.trim(),
        unit_of_measure: detail.unit_of_measure.trim(), quantity_required: detail.quantity_ordered.trim(),
      };
      if (Object.values(entry).some(value => !value) || decimal(entry.quantity_required).value <= 0n) {
        throw new Error(`Detail line ${detail.line_no} requires item, branch, location, lot, U/M and positive quantity.`);
      }
      const inventory_key = JSON.stringify([entry.item_number, entry.branch_plant, normalize_location(entry.location), entry.lot_number]);
      if (units.has(inventory_key) && units.get(inventory_key) !== entry.unit_of_measure) {
        throw new Error(`Item ${entry.item_number}, lot ${entry.lot_number} has mixed U/M; convert the Excel quantities to one unit before preparation.`);
      }
      units.set(inventory_key, entry.unit_of_measure);
      const prior = grouped.get(inventory_key);
      if (prior) prior.quantity_required = combine(prior.quantity_required, entry.quantity_required, false);
      else grouped.set(inventory_key, entry);
    }
  }
  if (!grouped.size) throw new Error('At least one sales detail is required for lot preparation.');
  return [...grouped.values()];
}

/** Process every sales line in batches while its corresponding JDE application is open. */
export class LotPreparation {
  constructor(private readonly inventory: LotInventoryOperations, private readonly on_ready?: (result: LotPreparationResult) => void) {}

  /** Read aggregated demand once, save shortfall additions, then release lots after acknowledged hold removal. */
  async prepare(data: SalesOrderTestData | readonly SalesOrderTestData[]): Promise<LotPreparationResult[]> {
    const results: LotPreparationResult[] = [];
    const known_lots = new Set<string>();
    const requirements = lot_requirements(data);
    console.info(`[Lot Preparation] Combined demand for ${'details' in data ? 1 : data.length} selected test case(s); ${requirements.length} unique item/branch/lot/location/UOM requirement(s). One availability pass follows.`);
    console.table(requirements);
    const initial = await this.inventory.read_on_hand(requirements);
    if (initial.length !== requirements.length) throw new Error('Incomplete initial On Hand results; no inventory adjustments submitted.');
    const additions: InventoryAddition[] = [];
    const held_lots = new Map<string, LotRequirement>();
    for (const [index, requirement] of requirements.entries()) {
      const before = initial[index];
      const on_hand = before.location_exists ? before.on_hand_quantity : '0';
      const shortfall = quantity_shortfall(requirement.quantity_required, on_hand);
      if (!before.lot_exists && before.location_exists) throw new Error('Inconsistent lot availability result.');
      const lot_key = JSON.stringify([requirement.item_number, requirement.branch_plant, requirement.lot_number]);
      const created = !before.lot_exists && !known_lots.has(lot_key);
      if (shortfall !== '0') {
        additions.push({ requirement, quantity: shortfall });
        known_lots.add(lot_key);
      }
      // Existing lots can have sufficient stock while still carrying a hold (e.g. T).
      // Newly created lots retain their startup hold-removal step as well.
      if (created || before.lot_status_code.trim()) held_lots.set(lot_key, requirement);
      results.push({ ...requirement, created, hold_removed: false, lot_status_code: before.lot_status_code.trim(), quantity_added: shortfall, on_hand_quantity: on_hand });
    }
    console.info('[Lot Preparation] Initial On Hand compared with total demand. Add only the shortfall; preparation results are not a fresh stock measurement.');
    console.table(results.map(result => ({
      item_number: result.item_number, branch_plant: result.branch_plant, lot_number: result.lot_number,
      location: result.location, unit_of_measure: result.unit_of_measure,
      total_required: result.quantity_required, initial_on_hand: result.on_hand_quantity, quantity_to_add: result.quantity_added,
    })));
    // Finish the full stock inquiry before switching to adjustments. Never retry
    // a batch after an uncertain save: earlier entries may already be committed.
    // Sufficient On Hand alone does not make a held lot ready for sales entry.
    const published = new Set<LotPreparationResult>();
    const publish = (result: LotPreparationResult) => {
      if (published.has(result)) return;
      published.add(result);
      this.on_ready?.({ ...result });
    };
    const lot_key = (requirement: LotRequirement) => JSON.stringify([requirement.item_number, requirement.branch_plant, requirement.lot_number]);
    // Sufficient, unheld lots can be used while other lots still need inventory work.
    for (const result of results) {
      if (result.quantity_added === '0' && !held_lots.has(lot_key(result))) publish(result);
    }
    if (additions.length) await this.inventory.add_quantities(additions);
    // Report the initial stock plus successful saves. Do not reopen P41202 or
    // the lot master to reread records after preparation has completed.
    for (const result of results) {
      result.on_hand_quantity = combine(result.on_hand_quantity, result.quantity_added, false);
      if (!held_lots.has(lot_key(result))) publish(result);
    }
    const removed = (requirement: LotRequirement) => {
      for (const result of results.filter(result => lot_key(result) === lot_key(requirement))) {
        result.hold_removed = true;
        result.lot_status_code = '';
        publish(result);
      }
    };
    if (held_lots.size) {
      await this.inventory.remove_lot_holds([...held_lots.values()], removed);
      // Support batch-only implementations; real JDE saves notify each lot immediately.
      for (const requirement of held_lots.values()) removed(requirement);
    }
    return results;
  }
}
