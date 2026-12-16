/** Runtime identifiers belong to one Excel case; never reuse them across selected cases. */
export interface RuntimeInput { test_no: string; order_number: string; load_number: string; hold_code: string }
export interface RunSelection { steps?: number[]; runtime_inputs?: RuntimeInput[] }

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
  const runtime_inputs = rows.map(row => {
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).some(key => !['test_no', 'order_number', 'load_number', 'hold_code'].includes(key))) throw new Error('Invalid runtime input fields.');
    const value = Object.fromEntries(['test_no', 'order_number', 'load_number', 'hold_code'].map(key => {
      const text = row[key] ?? '';
      if (typeof text !== 'string' || text.length > 128) throw new Error('Runtime inputs must be short text values.');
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
    if (!steps.includes(2) && steps.some(step => [3, 4, 5, 8, 11, 12, 13, 14, 15].includes(step)) && !row?.order_number) throw new Error(`Test ${test_no}: enter an existing order number.`);
    if (!steps.includes(5) && steps.some(step => [6, 7, 9, 10].includes(step)) && !row?.load_number) throw new Error(`Test ${test_no}: enter an existing load number.`);
    if (steps.includes(3) && !steps.includes(2) && !row?.hold_code) throw new Error(`Test ${test_no}: enter the hold code to release.`);
  }
}
