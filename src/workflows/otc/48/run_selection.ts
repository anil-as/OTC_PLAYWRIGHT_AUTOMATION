// File role: Coordinates OTC48 workflow behavior in run_selection.ts.

/** Runtime identifiers belong to one Excel case; never reuse them across selected cases. */
export interface RuntimeInput {
  test_no: string; order_number: string; load_number: string; hold_code: string;
  branch_plant?: string; vehicle_type?: string; mode_of_transport?: string; carrier_number?: string;
  trailer_id?: string; seal_number?: string; ship_to?: string;
}
export interface RunSelection { steps?: number[]; runtime_inputs?: RuntimeInput[] }

/** Shared UI/server requirements: only sales data is sourced from Excel in selected-process mode. */
export const runtime_field_requirements: readonly { field: keyof RuntimeInput; label: string; steps: readonly number[]; unless?: number }[] = [
  { field: 'order_number', label: 'order number', steps: [3,4,5,8,11,12,13,14,15], unless: 2 },
  { field: 'load_number', label: 'load number', steps: [6,7,9,10], unless: 5 },
  { field: 'hold_code', label: 'hold code', steps: [3], unless: 2 },
  { field: 'branch_plant', label: 'branch plant', steps: [3], unless: 2 },
  { field: 'vehicle_type', label: 'vehicle type', steps: [5] },
  { field: 'mode_of_transport', label: 'mode of transport', steps: [5] },
  { field: 'carrier_number', label: 'carrier number', steps: [5] },
  { field: 'trailer_id', label: 'trailer ID', steps: [7] },
  { field: 'seal_number', label: 'seal number', steps: [7] },
  { field: 'ship_to', label: 'Ship To', steps: [10] },
];

/** Return just the inputs needed by this plan; created order/load identifiers are passed forward instead. */
export function required_runtime_fields(steps: readonly number[]) {
  return runtime_field_requirements.filter(rule => rule.steps.some(step => steps.includes(step)) && (rule.unless === undefined || !steps.includes(rule.unless)));
}

export const process_names = ['Sessions', 'Sales order entry', 'Release holds', 'Print acknowledgment', 'Build load',
  'Approve load', 'Trailer and seal', 'Pick confirm', 'Confirm load', 'Freight update',
  'Allocate freight to revenue business unit', 'Update preference on billable freight', 'Invoice edit', 'Print invoice domestic', 'Sales update'];

/** Validate before launching a browser. Printing includes its mandatory Invoice Edit dependency. */
export function parse_run_selection(fields: Record<string, unknown>): RunSelection {
  if (fields.steps === undefined && fields.runtime_inputs === undefined) return {};
  if (!Array.isArray(fields.steps) || !fields.steps.length || fields.steps.length > 14 ||
      fields.steps.some(value => !Number.isInteger(value) || value < 2 || value > 15)) throw new Error('Choose at least one process from 02 to 15.');
  const steps = [...new Set(fields.steps as number[])];
  if (steps.includes(14) && !steps.includes(13)) steps.push(13);
  const rows = fields.runtime_inputs ?? [];
  if (!Array.isArray(rows) || rows.length > 200) throw new Error('Runtime inputs must be a list of test inputs.');
  const seen = new Set<string>();
  const input_fields = ['test_no', ...runtime_field_requirements.map(rule => rule.field)];
  const runtime_inputs = rows.map(row => {
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).some(key => !input_fields.includes(key))) throw new Error('Invalid runtime input fields.');
    const value = Object.fromEntries(input_fields.map(key => {
      const text = row[key] ?? '';
      if (typeof text !== 'string' || text.length > 128 || /[\x00-\x1f]/.test(text)) throw new Error('Runtime inputs must be short text values.');
      return [key, text.trim()];
    })) as unknown as RuntimeInput;
    if (!value.test_no || seen.has(value.test_no)) throw new Error('Each runtime input needs a unique test number.');
    seen.add(value.test_no);
    for (const key of ['order_number', 'load_number'] as const) if (value[key] && !/^\d+$/.test(value[key])) throw new Error('Order and load numbers must contain digits only.');
    if (value.hold_code && !/^[a-zA-Z0-9]+$/.test(value.hold_code)) throw new Error('Hold code must contain letters or digits only.');
    return value;
  });
  return { steps: steps.sort((a, b) => a - b), runtime_inputs };
}

/** Reject incomplete or stale case mappings before any JDE action can be submitted. */
export function validate_runtime_inputs(selection: RunSelection, test_nos: string[]) {
  if (!selection.steps) return;
  const steps = selection.steps;
  if (selection.runtime_inputs?.some(row => !test_nos.includes(row.test_no))) throw new Error('Runtime input test numbers must match the previewed selection.');
  for (const test_no of test_nos) {
    const row = selection.runtime_inputs?.find(value => value.test_no === test_no);
    for (const rule of required_runtime_fields(steps)) if (!row?.[rule.field]) throw new Error(`Test ${test_no}: enter ${rule.label}.`);
  }
}
