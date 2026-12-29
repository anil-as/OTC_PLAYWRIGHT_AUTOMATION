// File role: Coordinates OTC48 workflow behavior in run_control.ts.

import { existsSync, readFileSync } from 'node:fs';

/** Check only between processes, never replay or interrupt a business submission.
 * Invalid control data fails closed; it must not silently disable an operator's stop.
 */
export function requested_stop_point(): number | undefined {
  const control_path = process.env.OTC48_RUN_CONTROL;
  if (control_path && existsSync(control_path)) {
    const control = JSON.parse(readFileSync(control_path, 'utf8')) as { after_step?: number };
    const after_step = control.after_step;
    if (typeof after_step !== 'number' || !Number.isInteger(after_step) || after_step < 1 || after_step > 15) throw new Error('Invalid workflow stop control. Execution stopped for review.');
    return after_step;
  }
}

/** Publish live progress only after the previous process's stop boundary is checked. */
export function stop_after_reached(process_no: number) {
  const after_step = requested_stop_point();
  if (after_step !== undefined && process_no > after_step) throw new Error(`OTC_STOPPED_AFTER_PROCESS:${after_step}`);
  if (process.env.OTC48_RUN_CONTROL && process_no <= 15) console.log('[Desktop process] ' + process_no);
}
