// File role: Coordinates OTC48 workflow behavior in simulated_job.ts.

/** Display-only stages. This module must never import live pages, sessions or submission code. */
export const simulated_stages = [
  '01 Sessions', '02 Sales Order Entry', '03 Holds', '04 Acknowledgment',
  '05 Load Build', '06 Approval', '07 Trailer/Seal', '08 Pick Confirm',
  '09 Confirm Load', '10 Freight Update', '11 Allocate Freight',
  '12 Update Preference', '13 Invoice Edit', '14 Print Invoice Domestic', '15 Sales Update',
] as const;
