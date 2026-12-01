// Centralize DOM contracts observed in the recordings/live application. If a JDE
// upgrade changes its HTML, update selectors here before changing business flows.
export const jdeLocators = {
  applicationFrame: 'iframe[name="e1menuAppIframe"]',
  formTextField: 'input:not([name^="qbe"]), textarea:not([name^="qbe"])',
  // Contains the explicit error/warning counts and their detailed messages.
  messagePanel: '#jdeINYFE',
  mainMenu: '#drop_mainmenu',
  loadingIndicator:
    '#procIndicatorFloatLyr > table > tbody > tr > .af_progressIndicator_indeterminate',
} as const;

// Header names remain stable when JDE virtualizes and reorders visible cells.
export const salesOrderLocators = {
  // P42101 detail subform. This differs from the older P4210 grid ID 0_1.
  gridId: '0_188_20',
  quantityOrdered: 'Quantity Ordered',
  itemNumber: 'Item Number',
  unitPrice: 'Unit Price',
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
