// File role: Provides shared workflow utility behavior in excel_reader.ts.

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import * as XLSX from 'xlsx';
import { otc48_config, type LoadBuildInput, type SalesOrderTestData, type TrailerSealInput } from '../config/otc/48.config';

// SheetJS returns formatted text below so customer/item identifiers retain their presentation.
type ExcelRow = Record<string, string>;

export interface WorkflowDateFilter {
  /** YYYY-MM-DD or MM/DD/YYYY. May be combined with TestNo selection. */
  date?: string;
  date_column?: string;
}

/** Normalize dates without locale-dependent parsing or timezone conversion. */
function workflow_date(value: unknown, context: string, date1904 = false): string {
  if (typeof value === 'number') {
    const parsed = Number.isFinite(value) && value >= 0 ? XLSX.SSF.parse_date_code(value, { date1904 }) : null;
    if (parsed) return workflow_date(`${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`, context);
  }
  const text = String(value ?? '').trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const parts = iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : us ? [Number(us[3]), Number(us[1]), Number(us[2])] : undefined;
  if (parts) {
    const [year, month, day] = parts;
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    if (year >= 1 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  throw new Error(`${context}: invalid date "${text}". Use YYYY-MM-DD, MM/DD/YYYY or an Excel date cell.`);
}

/** Full workflows default to every Header TestNo; ranges select existing numeric IDs inclusively. */
export function read_workflow_test_cases(
  selection = otc48_config.excel.workflow_test_nos,
  file_path = otc48_config.excel.file_path,
  date_filter: WorkflowDateFilter = { date: otc48_config.excel.workflow_date, date_column: otc48_config.excel.workflow_date_column },
) {
  const absolute_path = resolve(file_path);
  if (!existsSync(absolute_path)) throw new Error(`Excel workbook not found: ${absolute_path}`);
  const book = XLSX.readFile(absolute_path);
  const headers = sheet_rows(book, otc48_config.excel.sheets.header, ['TestNo']);
  const available = headers.map(row => String(row.TestNo).trim()).filter(Boolean);
  let selected = selection.trim().toLowerCase() === 'all'
    ? available : selection.split(',').flatMap(value => {
      const token = value.trim();
      const range = /^(\d+)\s*-\s*(\d+)$/.exec(token);
      if (!range) return [token];
      const start = BigInt(range[1]), end = BigInt(range[2]);
      if (start > end) throw new Error(`Invalid TestNo range "${token}": start must not exceed end.`);
      const matches = available.filter(id => /^\d+$/.test(id) && BigInt(id) >= start && BigInt(id) <= end);
      if (!matches.length) throw new Error(`TestNo range "${token}" matched no Header rows.`);
      return matches;
    });
  if (!selected.length || selected.some(value => !value)) throw new Error('Select at least one workflow TestNo.');
  if (new Set(selected).size !== selected.length) throw new Error('Workflow TestNos must be unique; check selection and Header rows.');
  for (const test_no of selected) {
    const count = available.filter(id => id === test_no).length;
    if (count !== 1) throw new Error(`TestNo ${test_no} must have exactly one Header row; found ${count}.`);
  }
  const date = date_filter.date?.trim();
  if (date) {
    const target = workflow_date(date, 'OTC48_TEST_DATE');
    const column = date_filter.date_column?.trim() || 'RequestedDate';
    sheet_rows(book, otc48_config.excel.sheets.header, [column]);
    // Raw numeric cells preserve real Excel dates regardless of their display format.
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets[otc48_config.excel.sheets.header], { raw: true, defval: '' });
    const date1904 = Boolean(book.Workbook?.WBProps?.date1904);
    selected = selected.filter(test_no => {
      const index = headers.findIndex(row => String(row.TestNo).trim() === test_no);
      return workflow_date(raw[index][column], `Header / TestNo ${test_no} / ${column}`, date1904) === target;
    });
    if (!selected.length) throw new Error(`No workflow TestNos match ${column}=${target} within selection "${selection}".`);
  }
  console.info(`[Workflow Selection] Workbook: ${absolute_path}; TestNos: ${selection}; date: ${date ? `${date_filter.date_column?.trim() || 'RequestedDate'}=${workflow_date(date, 'OTC48_TEST_DATE')}` : '(not set)'}.`);
  console.info(`[Workflow Selection] Matched ${selected.length} TestNo(s): ${selected.join(', ')}.`);
  // Validate every case, including trailer/seal data, before any live session or transaction.
  return selected.map(test_no => ({
    data: read_sales_order_test_data(test_no, file_path),
    trailer_seal: read_trailer_seal_input(test_no, file_path),
  }));
}

/** Others.VehicleID supplies JDE's Trailer ID; identifiers remain formatted strings. */
export function read_trailer_seal_input(
  test_no = otc48_config.excel.test_no,
  file_path = otc48_config.excel.file_path,
): TrailerSealInput {
  const selected_test_no = String(test_no).trim();
  if (!selected_test_no) throw new Error('A TestNo is required to select trailer/seal data.');
  const absolute_path = resolve(file_path);
  if (!existsSync(absolute_path)) throw new Error(`Excel workbook not found: ${absolute_path}`);
  const book = XLSX.readFile(absolute_path);
  const rows = sheet_rows(book, otc48_config.excel.sheets.others, ['TestNo', 'VehicleID', 'SealNumber'])
    .filter(row => String(row.TestNo).trim() === selected_test_no);
  if (rows.length !== 1) throw new Error(`TestNo ${selected_test_no} must have exactly one Others row for trailer/seal data; found ${rows.length}.`);
  const context = `Others / TestNo ${selected_test_no}`;
  return {
    trailer_id: required(rows[0], 'VehicleID', context),
    seal_number: required(rows[0], 'SealNumber', context),
  };
}

/** Independent trailer/seal input; the full workflow passes its newly built load. */
export function read_trailer_seal_load_number() {
  const load_number = (process.env.OTC48_TRAILER_LOAD_NUMBER || '').trim();
  if (!/^\d+$/.test(load_number)) throw new Error('Set OTC48_TRAILER_LOAD_NUMBER to an existing load for trailer/seal information.');
  return load_number;
}

/** Independent Load Build input; the full workflow passes its newly created order. */
export function read_load_build_order_number() {
  const order_number = (process.env.OTC48_LOAD_ORDER_NUMBER || '').trim();
  if (!/^\d+$/.test(order_number)) throw new Error('Set OTC48_LOAD_ORDER_NUMBER to an existing sales order for independent load building.');
  return order_number;
}

/** Independent Confirm Load input; the full workflow passes its newly built load. */
export function read_confirm_load_number() {
  const load_number = (process.env.OTC48_CONFIRM_LOAD_NUMBER || '').trim();
  if (!/^\d+$/.test(load_number)) throw new Error('Set OTC48_CONFIRM_LOAD_NUMBER to an existing load for independent load confirmation.');
  return load_number;
}

/** Independent Pick Confirm input; the full workflow passes its newly created order. */
export function read_pick_confirm_order_number() {
  const order_number = (process.env.OTC48_PICK_ORDER_NUMBER || '').trim();
  if (!/^\d+$/.test(order_number)) throw new Error('Set OTC48_PICK_ORDER_NUMBER to an existing sales order for independent pick confirmation.');
  return order_number;
}

/** Independent Print ACK input; the full workflow passes its newly created order. */
export function read_print_ack_order_number() {
  const order_number = (process.env.OTC48_ACK_ORDER_NUMBER || '').trim();
  if (!/^\d+$/.test(order_number)) throw new Error('Set OTC48_ACK_ORDER_NUMBER to an existing sales order for independent acknowledgment printing.');
  return order_number;
}

/** Existing-order inputs for independent hold commands; the workflow uses its new order. */
export function read_hold_process_test_data(require_order = false) {
  const hold_code = (process.env.OTC48_HOLD_CODE || '').trim();
  const order_number = (process.env.OTC48_HOLD_ORDER_NUMBER || '').trim();
  if (!hold_code) throw new Error('Set OTC48_HOLD_CODE to run an independent hold process.');
  if (require_order && !order_number) throw new Error('Set OTC48_HOLD_ORDER_NUMBER to release an existing order.');
  const branch_plant = (process.env.OTC48_HOLD_BRANCH_PLANT || '').trim() || read_sales_order_test_data().header.branch_plant;
  return { hold_code: hold_code, order_number: order_number, branch_plant: branch_plant };
}

/** Include the sheet/test context in validation errors before any order-entry actions run. */
function required(row: ExcelRow, column: string, context: string): string {
  const value = String(row[column] ?? '').trim();
  if (!value) throw new Error(`${context}: ${column} is required.`);
  return value;
}

/** Enforce each worksheet's schema rather than silently accepting misspelled headings. */
function sheet_rows(book: XLSX.WorkBook, sheet_name: string, columns: string[]): ExcelRow[] {
  const sheet = book.Sheets[sheet_name];
  if (!sheet) throw new Error(`Excel worksheet "${sheet_name}" was not found.`);
  const headings = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false })[0] || [];
  for (const column of columns) {
    if (!headings.includes(column)) throw new Error(`Worksheet "${sheet_name}" is missing column "${column}".`);
  }
  // raw:false preserves Excel display formatting; defval makes blank-cell validation consistent.
  return XLSX.utils.sheet_to_json<ExcelRow>(sheet, { raw: false, defval: '' });
}

function load_build_input(header: ExcelRow, test_no: string): LoadBuildInput {
  const context = `Header / TestNo ${test_no}`;
  return {
    vehicle_type: required(header, 'VehicleType', context),
    mode_of_transport: required(header, 'ModeOfTrn', context),
    carrier_number: required(header, 'CarrierNumber', context),
  };
}

/** Independent Load Build also uses the selected Excel Header row. */
export function read_load_build_test_data(
  test_no = otc48_config.excel.test_no,
  file_path = otc48_config.excel.file_path,
): LoadBuildInput {
  const selected_test_no = String(test_no).trim();
  if (!selected_test_no) throw new Error('A TestNo is required to select Load Build data.');
  const absolute_path = resolve(file_path);
  if (!existsSync(absolute_path)) throw new Error(`Excel workbook not found: ${absolute_path}`);
  const book = XLSX.readFile(absolute_path);
  const headers = sheet_rows(book, otc48_config.excel.sheets.header,
    ['TestNo', 'VehicleType', 'ModeOfTrn', 'CarrierNumber'])
    .filter(row => String(row.TestNo).trim() === selected_test_no);
  if (headers.length !== 1) throw new Error(`TestNo ${selected_test_no} must have exactly one Header row; found ${headers.length}.`);
  return load_build_input(headers[0], selected_test_no);
}

/** Join Header, Detail and Others by TestNo; validate the complete order before returning it. */
export function read_sales_order_test_data(
  test_no = otc48_config.excel.test_no,
  file_path = otc48_config.excel.file_path,
): SalesOrderTestData {
  const selected_test_no = String(test_no).trim();
  if (!selected_test_no) throw new Error('A TestNo is required to select sales order data.');
  const absolute_path = resolve(file_path);
  if (!existsSync(absolute_path)) throw new Error(`Excel workbook not found: ${absolute_path}`);

  const book = XLSX.readFile(absolute_path, { dateNF: 'mm/dd/yyyy' });
  const { sheets } = otc48_config.excel;
  const matches_test = (row: ExcelRow) => String(row.TestNo).trim() === selected_test_no;
  // Require exactly one header to prevent combining unrelated orders or duplicate header rows.
  const headers = sheet_rows(book, sheets.header,
    ['TestNo', 'BranchPlant', 'SoldTo', 'ShipTo', 'CustomerPO', 'RequestedDate',
      'VehicleType', 'ModeOfTrn', 'CarrierNumber']).filter(matches_test);
  if (headers.length !== 1) {
    throw new Error(`TestNo ${selected_test_no} must have exactly one Header row; found ${headers.length}.`);
  }
  const context = `Header / TestNo ${selected_test_no}`;
  const header = headers[0];
  const detail_rows = sheet_rows(book, sheets.detail,
    ['TestNo', 'LineNo', 'QuantityOrdered', 'UnitOfMeasure', 'ItemNumber', 'Location', 'LotNumber']).filter(matches_test);
  if (!detail_rows.length) throw new Error(`TestNo ${selected_test_no} needs at least one Detail row.`);

  const line_numbers = new Set<number>();
  const details = detail_rows.map((row) => {
    const detail_context = `Detail / TestNo ${selected_test_no}`;
    const line_no = Number(required(row, 'LineNo', detail_context));
    // Unique positive line numbers give deterministic ordering for multiple detail rows.
    if (!Number.isInteger(line_no) || line_no < 1 || line_numbers.has(line_no)) {
      throw new Error(`${detail_context}: LineNo must be a unique positive integer.`);
    }
    line_numbers.add(line_no);
    const quantity_ordered = required(row, 'QuantityOrdered', detail_context);
    if (!Number.isFinite(Number(quantity_ordered)) || Number(quantity_ordered) <= 0) {
      throw new Error(`${detail_context} / LineNo ${line_no}: QuantityOrdered must be a positive number.`);
    }
    const unit_price = String(row.UnitPrice ?? '').trim();
    // Price is optional; preserve an explicit zero instead of treating it as blank.
    if (unit_price && (!Number.isFinite(Number(unit_price)) || Number(unit_price) < 0)) {
      throw new Error(`${detail_context} / LineNo ${line_no}: UnitPrice must be zero or greater.`);
    }
    return {
      line_no: line_no,
      quantity_ordered: quantity_ordered,
      unit_price: unit_price || undefined,
      location: required(row, 'Location', `${detail_context} / LineNo ${line_no}`),
      lot_number: required(row, 'LotNumber', `${detail_context} / LineNo ${line_no}`),
      unit_of_measure: required(row, 'UnitOfMeasure', detail_context),
      item_number: required(row, 'ItemNumber', detail_context),
    };
  }).sort((left, right) => left.line_no - right.line_no);

  return {
    test_no: selected_test_no,
    header: {
      branch_plant: required(header, 'BranchPlant', context),
      sold_to: required(header, 'SoldTo', context),
      ship_to: required(header, 'ShipTo', context),
      customer_po: required(header, 'CustomerPO', context),
      requested_date: required(header, 'RequestedDate', context),
    },
    details,
    load_build: load_build_input(header, selected_test_no),
    // Others may have zero/multiple matching rows; its extra columns are available to future steps.
    others: sheet_rows(book, sheets.others, ['TestNo']).filter(matches_test),
  };
}
