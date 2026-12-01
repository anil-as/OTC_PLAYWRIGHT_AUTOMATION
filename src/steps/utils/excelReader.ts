import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import * as XLSX from 'xlsx';
import { otc48Config, type SalesOrderTestData } from '../../config/OTC/48.config';

// SheetJS returns formatted text below so customer/item identifiers retain their presentation.
type ExcelRow = Record<string, string>;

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
    ['TestNo', 'BranchPlant', 'SoldTo', 'ShipTo', 'CustomerPO', 'RequestedDate']).filter(matchesTest);
  if (headers.length !== 1) {
    throw new Error(`TestNo ${selectedTestNo} must have exactly one Header row; found ${headers.length}.`);
  }
  const context = `Header / TestNo ${selectedTestNo}`;
  const header = headers[0];
  const detailRows = sheetRows(book, sheets.detail,
    ['TestNo', 'LineNo', 'QuantityOrdered', 'UnitOfMeasure', 'ItemNumber']).filter(matchesTest);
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
    // Others may have zero/multiple matching rows; its extra columns are available to future steps.
    others: sheetRows(book, sheets.others, ['TestNo']).filter(matchesTest),
  };
}
