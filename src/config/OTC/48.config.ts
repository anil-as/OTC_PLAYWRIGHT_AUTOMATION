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
  location: string;
  lotNumber: string;
  unitOfMeasure: string;
  itemNumber: string;
}

export interface LoadBuildInput {
  vehicleType: string;
  modeOfTransport: string;
  carrierNumber: string;
}

export interface TrailerSealInput {
  trailerId: string;
  sealNumber: string;
}

/** Joined workbook data for one order; Others is retained for future workflow inputs. */
export interface SalesOrderTestData {
  testNo: string;
  header: SalesOrderHeader;
  details: SalesOrderDetail[];
  loadBuild: LoadBuildInput;
  others: Record<string, string>[];
}

/** JDE applications in workflow order. Omitted versions use the JDE default. */
export const otc48Config = {
  // 01 — Session setup and lot preparation
  sessionPreparation: {
    lotAvailability: { application: 'P41202' },
    inventoryAdjustment: { application: 'P4114' },
    lotHoldRemoval: { application: 'P4108' },
  },

  // 02 — Sales order entry
  salesOrderEntry: {
    application: 'P42101',
    version: 'ODC0002',
  },

  // 03 — Order hold password lookup and release
  holdProcess: {
    passwordLookup: { application: 'P42090' },
    orderRelease: { application: 'P43070', version: 'ODC0001' },
  },

  // 04 — Sales order acknowledgment
  printAck: { application: 'bv', program: 'R5542565A', version: 'ODC0001' },

  // 05 — Load building
  loadBuild: { application: 'P4915', version: 'ODC0012' },

  // 06 — Load tender, acceptance and approval
  approveLoad: { application: 'P4960', version: 'ODC0012' },

  // 07 — Trailer and seal information
  trailerSeal: { application: 'P5549380', version: 'ODC0001' },

  // 08 - Pick confirmation, repeating Find until the current order has no pending rows
  pickConfirm: { application: 'P4205', version: 'ODC0002', orderType: 'S1', maxConfirmationBatches: 100 },

  // 09 - Load confirmation (separate version from tender/approval)
  confirmLoad: { application: 'P4960', version: 'ODC0002', query: '(new)', maxConfirmationForms: 10 },

  // 10 - Freight update; data-selection literals come from the current workflow.
  freightUpdate: { application: 'bv', program: 'R4981', version: 'ODC0001' },

  // Shared F4981 lookup for freight reports; not a separate workflow process.
  freightReportInputs: { application: 'databrowser', table: 'F4981', resultsTimeoutMs: 120_000, refreshIntervalMs: 3_000 },
  // 11 - Allocate freight to the revenue business unit (main session).
  allocateFreight: { application: 'bv', program: 'R554982A', version: 'ODC0002' },
  // 12 - Update preference on billable freight (secondary session, after 11 is acknowledged).
  updateBillableFreightPreference: { application: 'bv', program: 'R554981A', version: 'SCH0001' },

  // 13 - Invoice Edit in secondary; output dialogs advance by their actual form identity.
  invoiceEdit: { application: 'bv', program: 'R5542INV', version: 'ODCTST01', maxOutputForms: 6 },
  // 14 - Prepare in main concurrently; submit after Invoice Edit acknowledgement.
  printInvoiceDomestic: { application: 'bv', program: 'R55425653', version: 'ODC0001' },
  // 15 - Sales Update in main, after the invoice report submissions are acknowledged.
  salesUpdate: { application: 'bv', program: 'R42800', version: 'ODC0001', maxOutputForms: 6 },

  // Shared workbook selection and sheet contracts
  excel: {
    // Resolve relative to this file so the default workbook does not depend on terminal cwd.
    filePath: process.env.OTC48_EXCEL_FILE || resolve(__dirname, '../../../tests/OTC/48/SalesOrderEntry.xlsx'),
    testNo: process.env.OTC48_TEST_NO || '1',
    // Full workflows run all Header TestNos; standalone processes retain testNo above.
    get workflowTestNos() { return process.env.OTC48_TEST_NOS || 'all'; },
    get workflowDate() { return process.env.OTC48_TEST_DATE || ''; },
    get workflowDateColumn() { return process.env.OTC48_TEST_DATE_COLUMN || 'RequestedDate'; },
    // Sheet names and column names are case-sensitive contracts with excelReader.ts.
    sheets: { header: 'Header', detail: 'Detail', others: 'Others' },
  },
} as const;
