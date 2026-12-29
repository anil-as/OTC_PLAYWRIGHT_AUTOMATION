// File role: Provides shared Playwright and JDE foundation behavior in locators.ts.

// Centralize DOM contracts observed in the recordings/live application. If a JDE
// upgrade changes its HTML, update selectors here before changing business flows.
// Shared: Yes — common JDE shell and form selectors belong here for all pages.
export const jde_locators = {
  application_frame: 'iframe[name="e1menuAppIframe"]',
  form_text_field: 'input:not([name^="qbe"]), textarea:not([name^="qbe"])',
  // Contains the explicit error/warning counts and their detailed messages.
  message_panel: '#jdeINYFE',
  form_heading: '#formHeading',
  report_heading: '#formHeading, #jdeFormTitle',
  main_menu: '#drop_mainmenu',
  loading_indicator:
    '#procIndicatorFloatLyr > table > tbody > tr > .af_progressIndicator_indeterminate',
  progress_indicators: '.af_progressIndicator_indeterminate',
} as const;

export const hold_release_locators = {
  // Combine this with the Order Number accessible name rather than a column-position ID.
  order_number_filter: 'input[name^="qbe"]',
  hold_code_column: 'Hd Cd',
  grid_id: '0_1',
} as const;

export const print_ack_locators = {
  left_operand: '#LeftOperand1',
  comparison: '#Comparison1',
  order_literal: '#RightOperand1',
  literal_field: '#LITtf',
} as const;

export const pick_confirm_locators = {
  select_all_records: /^(?:Select|Clear) all fetched records$/,
  data_rows: 'tr[id^="G"][id*="_R"]',
  row_selectors: 'input[type="checkbox"], input[type="radio"]',
  empty_results: /^\s*(?:No (?:records|rows)(?: (?:found|fetched|to display))?\.?|Records\s*(?:0(?:\s*[-\u2013]\s*0)?|1\s*[-\u2013]\s*0)|0\s+Records)\s*$/i,
} as const;

export const confirm_load_locators = {
  query_list: '#AQFormQueryList',
  select_all_records: /^(?:Select|Clear) all fetched records$/,
  data_rows: 'tr[id^="G"][id*="_R"]',
  empty_results: /^\s*No\s+records\s+found\.?\s*$/i,
} as const;

// Header names remain stable when JDE virtualizes and reorders visible cells.
export const sales_order_locators = {
  // P42101 detail subform. This differs from the older P4210 grid ID 0_1.
  grid_id: '0_188_20',
  quantity_ordered: 'Quantity Ordered',
  item_number: 'Item Number',
  unit_price: 'Unit Price',
  // Positions supplied by the recording; JdeGrid resolves their actual headers.
  location: { cell_position: 12 },
  lot_number: { cell_position: 13 },
  unit_of_measure: 'UoM',
  promised_delivery_date: 'Promised Delivery Date',
} as const;

// Alternative login selectors retained for reference. LoginPage currently uses
// accessible labels from the working recording instead of these element IDs.
export const login_locators = {
  username_input: '#username',
  password_input: '#password',
  login_button: '#loginBtn',
} as const;
