import { createBdd } from 'playwright-bdd';
import { JdeSession } from '../common/session';
import { LoadingPage } from '../utils/Loading';

// Optional BDD adapter for the reference feature. Current npm commands execute
// 00_OTC48_FULL_WORKFLOW.test.ts and its reusable test actions directly, without bddgen.
const { Given, Then } = createBdd();

Given('I am logged into JD Edwards', async ({ page }) => {
  await new JdeSession(page).login();
});

Given('the JDE dashboard is displayed', async ({ page }) => {
  await new LoadingPage(page).verifyDashboardLoaded();
});

Then('the main JDE dashboard is displayed', async ({ page }) => {
  await new LoadingPage(page).verifyDashboardLoaded();
});
