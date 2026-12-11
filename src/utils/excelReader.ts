import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import * as XLSX from 'xlsx';
import { otc48Config, type LoadBuildInput, type SalesOrderTestData, type TrailerSealInput } from '../config/OTC/48.config';

// SheetJS returns formatted text below so customer/item identifiers retain their presentation.
type ExcelRow = Record<string, string>;

export interface WorkflowDateFilter {
  /** YYYY-MM-DD or MM/DD/YYYY. May be combined with TestNo selection. */
  date?: string;
  dateColumn?: string;
}

/** Normalize dates without locale-dependent parsing or timezone conversion. */
function workflowDate(value: unknown, context: string, date1904 = false): string {
  if (typeof value === 'number') {
    const parsed = Number.isFinite(value) && value >= 0 ? XLSX.SSF.parse_date_code(value, { date1904 }) : null;
    if (parsed) return workflowDate(`${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`, context);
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
export function readWorkflowTestCases(
  selection = otc48Config.excel.workflowTestNos,
  filePath = otc48Config.excel.filePath,
  dateFilter: WorkflowDateFilter = { date: otc48Config.excel.workflowDate, dateColumn: otc48Config.excel.workflowDateColumn },
) {
  const absolutePath = resolve(filePath);
  if (!existsSync(absolutePath)) throw new Error(`Excel workbook not found: ${absolutePath}`);
  const book = XLSX.readFile(absolutePath);
  const headers = sheetRows(book, otc48Config.excel.sheets.header, ['TestNo']);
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
  for (const testNo of selected) {
    const count = available.filter(id => id === testNo).length;
    if (count !== 1) throw new Error(`TestNo ${testNo} must have exactly one Header row; found ${count}.`);
  }
  const date = dateFilter.date?.trim();
  if (date) {
    const target = workflowDate(date, 'OTC48_TEST_DATE');
    const column = dateFilter.dateColumn?.trim() || 'RequestedDate';
    sheetRows(book, otc48Config.excel.sheets.header, [column]);
    // Raw numeric cells preserve real Excel dates regardless of their display format.
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets[otc48Config.excel.sheets.header], { raw: true, defval: '' });
    const date1904 = Boolean(book.Workbook?.WBProps?.date1904);
    selected = selected.filter(testNo => {
      const index = headers.findIndex(row => String(row.TestNo).trim() === testNo);
      return workflowDate(raw[index][column], `Header / TestNo ${testNo} / ${column}`, date1904) === target;
    });
    if (!selected.length) throw new Error(`No workflow TestNos match ${column}=${target} within selection "${selection}".`);
  }
  console.info(`[Workflow Selection] Workbook: ${absolutePath}; TestNos: ${selection}; date: ${date ? `${dateFilter.dateColumn?.trim() || 'RequestedDate'}=${workflowDate(date, 'OTC48_TEST_DATE')}` : '(not set)'}.`);
  console.info(`[Workflow Selection] Matched ${selected.length} TestNo(s): ${selected.join(', ')}.`);
  // Validate every case, including trailer/seal data, before any live session or transaction.
  return selected.map(testNo => ({
    data: readSalesOrderTestData(testNo, filePath),
    trailerSeal: readTrailerSealInput(testNo, filePath),
  }));
}

/** Others.VehicleID supplies JDE's Trailer ID; identifiers remain formatted strings. */
export function readTrailerSealInput(
  testNo = otc48Config.excel.testNo,
  filePath = otc48Config.excel.filePath,
): TrailerSealInput {
  const selectedTestNo = String(testNo).trim();
  if (!selectedTestNo) throw new Error('A TestNo is required to select trailer/seal data.');
  const absolutePath = resolve(filePath);
  if (!existsSync(absolutePath)) throw new Error(`Excel workbook not found: ${absolutePath}`);
  const book = XLSX.readFile(absolutePath);
  const rows = sheetRows(book, otc48Config.excel.sheets.others, ['TestNo', 'VehicleID', 'SealNumber'])
    .filter(row => String(row.TestNo).trim() === selectedTestNo);
  if (rows.length !== 1) throw new Error(`TestNo ${selectedTestNo} must have exactly one Others row for trailer/seal data; found ${rows.length}.`);
  const context = `Others / TestNo ${selectedTestNo}`;
  return {
    trailerId: required(rows[0], 'VehicleID', context),
    sealNumber: required(rows[0], 'SealNumber', context),
  };
}

/** Independent trailer/seal input; the full workflow passes its newly built load. */
export function readTrailerSealLoadNumber() {
  const loadNumber = (process.env.OTC48_TRAILER_LOAD_NUMBER || '').trim();
  if (!/^\d+$/.test(loadNumber)) throw new Error('Set OTC48_TRAILER_LOAD_NUMBER to an existing load for trailer/seal information.');
  return loadNumber;
}

/** Independent Load Build input; the full workflow passes its newly created order. */
export function readLoadBuildOrderNumber() {
  const orderNumber = (process.env.OTC48_LOAD_ORDER_NUMBER || '').trim();
  if (!/^\d+$/.test(orderNumber)) throw new Error('Set OTC48_LOAD_ORDER_NUMBER to an existing sales order for independent load building.');
  return orderNumber;
}

/** Independent Confirm Load input; the full workflow passes its newly built load. */
export function readConfirmLoadNumber() {
  const loadNumber = (process.env.OTC48_CONFIRM_LOAD_NUMBER || '').trim();
  if (!/^\d+$/.test(loadNumber)) throw new Error('Set OTC48_CONFIRM_LOAD_NUMBER to an existing load for independent load confirmation.');
  return loadNumber;
}

/** Independent Pick Confirm input; the full workflow passes its newly created order. */
export function readPickConfirmOrderNumber() {
  const orderNumber = (process.env.OTC48_PICK_ORDER_NUMBER || '').trim();
  if (!/^\d+$/.test(orderNumber)) throw new Error('Set OTC48_PICK_ORDER_NUMBER to an existing sales order for independent pick confirmation.');
  return orderNumber;
}

/** Independent Print ACK input; the full workflow passes its newly created order. */
export function readPrintAckOrderNumber() {
  const orderNumber = (process.env.OTC48_ACK_ORDER_NUMBER || '').trim();
  if (!/^\d+$/.test(orderNumber)) throw new Error('Set OTC48_ACK_ORDER_NUMBER to an existing sales order for independent acknowledgment printing.');
  return orderNumber;
}

/** Existing-order inputs for independent hold commands; the workflow uses its new order. */
export function readHoldProcessTestData(requireOrder = false) {
  const holdCode = (process.env.OTC48_HOLD_CODE || '').trim();
  const orderNumber = (process.env.OTC48_HOLD_ORDER_NUMBER || '').trim();
  if (!holdCode) throw new Error('Set OTC48_HOLD_CODE to run an independent hold process.');
  if (requireOrder && !orderNumber) throw new Error('Set OTC48_HOLD_ORDER_NUMBER to release an existing order.');
  const branchPlant = (process.env.OTC48_HOLD_BRANCH_PLANT || '').trim() || readSalesOrderTestData().header.branchPlant;
  return { holdCode, orderNumber, branchPlant };
}

/** Include the sheet/test context in validation errors before any order-entry actions run. */
function required(row: ExcelRow, column: string, context: string): string {
  const value = String(row[column] ?? '').trim();
  if (!value) throw new Error(`${context}: ${column} is required.`);
  return value;
}

/** Enforce each worksheet's schema rather than silently accepting misspelled headings. */
function sheetRows(book: XLSX.WorkBook, sheetName: string, columns: string[]): ExcelRow[] {
  const sheet = book.Sheets[sheetName];
  if (!sheet) throw new Error(`Excel worksheet "${sheetName}" was not found.`);
  const headings = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false })[0] || [];
  for (const column of columns) {
    if (!headings.includes(column)) throw new Error(`Worksheet "${sheetName}" is missing column "${column}".`);
  }
  // raw:false preserves Excel display formatting; defval makes blank-cell validation consistent.
  return XLSX.utils.sheet_to_json<ExcelRow>(sheet, { raw: false, defval: '' });
}

function loadBuildInput(header: ExcelRow, testNo: string): LoadBuildInput {
  const context = `Header / TestNo ${testNo}`;
  return {
    vehicleType: required(header, 'VehicleType', context),
    modeOfTransport: required(header, 'ModeOfTrn', context),
    carrierNumber: required(header, 'CarrierNumber', context),
  };
}

/** Independent Load Build also uses the selected Excel Header row. */
export function readLoadBuildTestData(
  testNo = otc48Config.excel.testNo,
  filePath = otc48Config.excel.filePath,
): LoadBuildInput {
  const selectedTestNo = String(testNo).trim();
  if (!selectedTestNo) throw new Error('A TestNo is required to select Load Build data.');
  const absolutePath = resolve(filePath);
  if (!existsSync(absolutePath)) throw new Error(`Excel workbook not found: ${absolutePath}`);
  const book = XLSX.readFile(absolutePath);
  const headers = sheetRows(book, otc48Config.excel.sheets.header,
    ['TestNo', 'VehicleType', 'ModeOfTrn', 'CarrierNumber'])
    .filter(row => String(row.TestNo).trim() === selectedTestNo);
  if (headers.length !== 1) throw new Error(`TestNo ${selectedTestNo} must have exactly one Header row; found ${headers.length}.`);
  return loadBuildInput(headers[0], selectedTestNo);
}

/** Join Header, Detail and Others by TestNo; validate the complete order before returning it. */
export function readSalesOrderTestData(
  testNo = otc48Config.excel.testNo,
  filePath = otc48Config.excel.filePath,
): SalesOrderTestData {
  const selectedTestNo = String(testNo).trim();
  if (!selectedTestNo) throw new Error('A TestNo is required to select sales order data.');
  const absolutePath = resolve(filePath);
  if (!existsSync(absolutePath)) throw new Error(`Excel workbook not found: ${absolutePath}`);

  const book = XLSX.readFile(absolutePath, { dateNF: 'mm/dd/yyyy' });
  const { sheets } = otc48Config.excel;
  const matchesTest = (row: ExcelRow) => String(row.TestNo).trim() === selectedTestNo;
  // Require exactly one header to prevent combining unrelated orders or duplicate header rows.
  const headers = sheetRows(book, sheets.header,
    ['TestNo', 'BranchPlant', 'SoldTo', 'ShipTo', 'CustomerPO', 'RequestedDate',
      'VehicleType', 'ModeOfTrn', 'CarrierNumber']).filter(matchesTest);
  if (headers.length !== 1) {
    throw new Error(`TestNo ${selectedTestNo} must have exactly one Header row; found ${headers.length}.`);
  }
  const context = `Header / TestNo ${selectedTestNo}`;
  const header = headers[0];
  const detailRows = sheetRows(book, sheets.detail,
    ['TestNo', 'LineNo', 'QuantityOrdered', 'UnitOfMeasure', 'ItemNumber', 'Location', 'LotNumber']).filter(matchesTest);
  if (!detailRows.length) throw new Error(`TestNo ${selectedTestNo} needs at least one Detail row.`);

  const lineNumbers = new Set<number>();
  const details = detailRows.map((row) => {
    const detailContext = `Detail / TestNo ${selectedTestNo}`;
    const lineNo = Number(required(row, 'LineNo', detailContext));
    // Unique positive line numbers give deterministic ordering for multiple detail rows.
    if (!Number.isInteger(lineNo) || lineNo < 1 || lineNumbers.has(lineNo)) {
      throw new Error(`${detailContext}: LineNo must be a unique positive integer.`);
    }
    lineNumbers.add(lineNo);
    const quantityOrdered = required(row, 'QuantityOrdered', detailContext);
    if (!Number.isFinite(Number(quantityOrdered)) || Number(quantityOrdered) <= 0) {
      throw new Error(`${detailContext} / LineNo ${lineNo}: QuantityOrdered must be a positive number.`);
    }
    const unitPrice = String(row.UnitPrice ?? '').trim();
    // Price is optional; preserve an explicit zero instead of treating it as blank.
    if (unitPrice && (!Number.isFinite(Number(unitPrice)) || Number(unitPrice) < 0)) {
      throw new Error(`${detailContext} / LineNo ${lineNo}: UnitPrice must be zero or greater.`);
    }
    return {
      lineNo,
      quantityOrdered,
      unitPrice: unitPrice || undefined,
      location: required(row, 'Location', `${detailContext} / LineNo ${lineNo}`),
      lotNumber: required(row, 'LotNumber', `${detailContext} / LineNo ${lineNo}`),
      unitOfMeasure: required(row, 'UnitOfMeasure', detailContext),
      itemNumber: required(row, 'ItemNumber', detailContext),
    };
  }).sort((left, right) => left.lineNo - right.lineNo);

  return {
    testNo: selectedTestNo,
    header: {
      branchPlant: required(header, 'BranchPlant', context),
      soldTo: required(header, 'SoldTo', context),
      shipTo: required(header, 'ShipTo', context),
      customerPO: required(header, 'CustomerPO', context),
      requestedDate: required(header, 'RequestedDate', context),
    },
    details,
    loadBuild: loadBuildInput(header, selectedTestNo),
    // Others may have zero/multiple matching rows; its extra columns are available to future steps.
    others: sheetRows(book, sheets.others, ['TestNo']).filter(matchesTest),
  };
}

