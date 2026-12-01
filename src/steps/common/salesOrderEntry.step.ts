import { createBdd } from 'playwright-bdd';
import { SalesOrderEntryPage } from '../../pages/OTC/48/SalesOrderEntry';
import { readSalesOrderTestData } from '../utils/excelReader';

// Optional BDD adapter. The runnable salesorder.test.ts action uses the same reader/page.
const { When } = createBdd();

When('I complete Sales Order Entry using the Excel test data', async ({ page }) => {
  // Validate the workbook before opening the order-entry screen.
  const data = readSalesOrderTestData();
  await new SalesOrderEntryPage(page).enterSalesOrder(data);
});
