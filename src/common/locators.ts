// Centralize DOM contracts observed in the recordings/live application. If a JDE
// upgrade changes its HTML, update selectors here before changing business flows.
export const jdeLocators = {
  applicationFrame: 'iframe[name="e1menuAppIframe"]',
  formTextField: 'input:not([name^="qbe"]), textarea:not([name^="qbe"])',
  // Contains the explicit error/warning counts and their detailed messages.
  messagePanel: '#jdeINYFE',
  formHeading: '#formHeading',
  reportHeading: '#formHeading, #jdeFormTitle',
  mainMenu: '#drop_mainmenu',
  loadingIndicator:
    '#procIndicatorFloatLyr > table > tbody > tr > .af_progressIndicator_indeterminate',
  progressIndicators: '.af_progressIndicator_indeterminate',
} as const;

export const holdReleaseLocators = {
  // Combine this with the Order Number accessible name rather than a column-position ID.
  orderNumberFilter: 'input[name^="qbe"]',
  holdCodeColumn: 'Hd Cd',
  gridId: '0_1',
} as const;

export const printAckLocators = {
  leftOperand: '#LeftOperand1',
  comparison: '#Comparison1',
  orderLiteral: '#RightOperand1',
  literalField: '#LITtf',
} as const;

export const pickConfirmLocators = {
  selectAllRecords: /^(?:Select|Clear) all fetched records$/,
  dataRows: 'tr[id^="G"][id*="_R"]',
  rowSelectors: 'input[type="checkbox"], input[type="radio"]',
  emptyResults: /^\s*(?:No (?:records|rows)(?: (?:found|fetched|to display))?\.?|Records\s*(?:0(?:\s*[-\u2013]\s*0)?|1\s*[-\u2013]\s*0)|0\s+Records)\s*$/i,
} as const;

export const confirmLoadLocators = {
  queryList: '#AQFormQueryList',
  selectAllRecords: /^(?:Select|Clear) all fetched records$/,
  dataRows: 'tr[id^="G"][id*="_R"]',
  emptyResults: /^\s*No\s+records\s+found\.?\s*$/i,
} as const;

// Header names remain stable when JDE virtualizes and reorders visible cells.
export const salesOrderLocators = {
  // P42101 detail subform. This differs from the older P4210 grid ID 0_1.
  gridId: '0_188_20',
  quantityOrdered: 'Quantity Ordered',
  itemNumber: 'Item Number',
  unitPrice: 'Unit Price',
  // Positions supplied by the recording; JdeGrid resolves their actual headers.
  location: { cellPosition: 12 },
  lotNumber: { cellPosition: 13 },
  unitOfMeasure: 'UoM',
  promisedDeliveryDate: 'Promised Delivery Date',
} as const;

// Alternative login selectors retained for reference. LoginPage currently uses
// accessible labels from the working recording instead of these element IDs.
export const loginLocators = {
  usernameInput: '#username',
  passwordInput: '#password',
  loginButton: '#loginBtn',
} as const;
