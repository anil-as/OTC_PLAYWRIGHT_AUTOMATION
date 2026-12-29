// File role: Defines JDE environment or OTC48 program configuration in 48.config.ts.

import { resolve } from 'node:path';

/** One Header sheet row per TestNo. Identifiers stay strings to preserve leading zeros. */
export interface SalesOrderHeader {
  branch_plant: string;
  sold_to: string;
  ship_to: string;
  customer_po: string;
  requested_date: string;
}

/** One or more Detail rows per TestNo; promised delivery is deliberately not an Excel input. */
export interface SalesOrderDetail {
  line_no: number;
  quantity_ordered: string;
  unit_price?: string;
  location: string;
  lot_number: string;
  unit_of_measure: string;
  item_number: string;
}

export interface LoadBuildInput {
  vehicle_type: string;
  mode_of_transport: string;
  carrier_number: string;
}

export interface TrailerSealInput {
  trailer_id: string;
  seal_number: string;
}

/** Joined workbook data for one order; Others is retained for future workflow inputs. */
export interface SalesOrderTestData {
  test_no: string;
  header: SalesOrderHeader;
  details: SalesOrderDetail[];
  load_build: LoadBuildInput;
  others: Record<string, string>[];
}

/** JDE applications in workflow order. Omitted versions use the JDE default. */
export const otc48_config = {
  // 01 — Session setup and lot preparation
  session_preparation: {
    lot_availability: { application: 'P41202' },
    inventory_adjustment: { application: 'P4114' },
    lot_hold_removal: { application: 'P4108' },
  },

  // 02 — Sales order entry
  sales_order_entry: {
    application: 'P42101',
    version: 'ODC0002',
  },

  // 03 — Order hold password lookup and release
  hold_process: {
    password_lookup: { application: 'P42090' },
    order_release: { application: 'P43070', version: 'ODC0001' },
  },

  // 04 — Sales order acknowledgment
  print_ack: { application: 'bv', program: 'R5542565A', version: 'ODC0001' },

  // 05 — Load building
  load_build: { application: 'P4915', version: 'ODC0012' },

  // 06 — Load tender, acceptance and approval
  approve_load: { application: 'P4960', version: 'ODC0012' },

  // 07 — Trailer and seal information
  trailer_seal: { application: 'P5549380', version: 'ODC0001' },

  // 08 - Pick confirmation, repeating Find until the current order has no pending rows
  pick_confirm: { application: 'P4205', version: 'ODC0002', order_type: 'S1', max_confirmation_batches: 100 },

  // 09 - Load confirmation (separate version from tender/approval)
  confirm_load: { application: 'P4960', version: 'ODC0002', query: '(new)', max_confirmation_forms: 10 },

  // 10 - Freight update; data-selection literals come from the current workflow.
  freight_update: { application: 'bv', program: 'R4981', version: 'ODC0001' },

  // Shared F4981 lookup for freight reports; not a separate workflow process.
  freight_report_inputs: { application: 'databrowser', table: 'F4981', results_timeout_ms: 120_000, refresh_interval_ms: 3_000 },
  // 11 - Allocate freight to the revenue business unit (main session).
  allocate_freight: { application: 'bv', program: 'R554982A', version: 'ODC0002' },
  // 12 - Update preference on billable freight (secondary session, after 11 is acknowledged).
  update_billable_freight_preference: { application: 'bv', program: 'R554981A', version: 'SCH0001' },

  // 13 - Invoice Edit in secondary; output dialogs advance by their actual form identity.
  invoice_edit: { application: 'bv', program: 'R5542INV', version: 'ODCTST01', max_output_forms: 6 },
  // 14 - Prepare in main concurrently; submit after Invoice Edit acknowledgement.
  print_invoice_domestic: { application: 'bv', program: 'R55425653', version: 'ODC0001' },
  // 15 - Sales Update in main, after the invoice report submissions are acknowledged.
  sales_update: { application: 'bv', program: 'R42800', version: 'ODC0001', max_output_forms: 6 },

  // Shared workbook selection and sheet contracts
  excel: {
    // Resolve relative to this file so the default workbook does not depend on terminal cwd.
    file_path: process.env.OTC48_EXCEL_FILE || resolve(__dirname, '../../../tests/otc/48/sales_order_entry.xlsx'),
    test_no: process.env.OTC48_TEST_NO || '1',
    // Full workflows run all Header TestNos; standalone processes retain testNo above.
    get workflow_test_nos() { return process.env.OTC48_TEST_NOS || 'all'; },
    get workflow_date() { return process.env.OTC48_TEST_DATE || ''; },
    get workflow_date_column() { return process.env.OTC48_TEST_DATE_COLUMN || 'RequestedDate'; },
    // Sheet names and column names are case-sensitive contracts with excel_reader.ts.
    sheets: { header: 'Header', detail: 'Detail', others: 'Others' },
  },
} as const;
