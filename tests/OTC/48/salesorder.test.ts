import { test, type Page } from '@playwright/test';
import { SalesOrderEntryPage } from '../../../src/pages/OTC/48/SalesOrderEntry';
import { readSalesOrderTestData } from '../../../src/steps/utils/excelReader';

/** Reusable order-entry action; the calling workflow must already be logged in on page. */
export async function salesOrderEntry(page: Page) {
  await test.step('Sales Order Entry', async () => {
    const data = readSalesOrderTestData();
    // Keep authentication and open application state on the workflow's existing page.
    await new SalesOrderEntryPage(page).enterSalesOrder(data);
  });
}
