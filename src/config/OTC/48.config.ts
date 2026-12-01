import { resolve } from 'node:path';

/** One Header sheet row per TestNo. Identifiers stay strings to preserve leading zeros. */
export interface SalesOrderHeader {
  branchPlant: string;
  soldTo: string;
  shipTo: string;
  customerPO: string;
  requestedDate: string;
}

/** One or more Detail rows per TestNo; promised delivery is deliberately not an Excel input. */
export interface SalesOrderDetail {
  lineNo: number;
  quantityOrdered: string;
  unitPrice?: string;
  unitOfMeasure: string;
  itemNumber: string;
}

/** Joined workbook data for one order; Others is retained for future workflow inputs. */
export interface SalesOrderTestData {
  testNo: string;
  header: SalesOrderHeader;
  details: SalesOrderDetail[];
  others: Record<string, string>[];
}

/** Environment overrides select a workbook/test case without editing the workflow test. */
export const otc48Config = {
  salesOrderEntry: {
    // Application/version from the latest recording, replacing the older P4210 flow.
    application: 'P42101',
    version: 'ODC0002',
  },
  excel: {
    // Resolve relative to this file so the default workbook does not depend on terminal cwd.
    filePath: process.env.OTC48_EXCEL_FILE || resolve(__dirname, '../../../tests/OTC/48/SalesOrderEntry.xlsx'),
    testNo: process.env.OTC48_TEST_NO || '1',
    // Sheet names and column names are case-sensitive contracts with excelReader.ts.
    sheets: { header: 'Header', detail: 'Detail', others: 'Others' },
  },
} as const;
