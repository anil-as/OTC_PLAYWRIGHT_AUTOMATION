// File role: Binds OTC48 BDD steps to workflow code in 01_jde_login_sessions.step.ts.

import { createBdd } from 'playwright-bdd';
import { JdeSession } from '../common/session';
import { LoadingPage } from '../utils/loading';

// Optional BDD adapter for the reference feature. Current npm commands execute
// 00_otc48_full_workflow.test.ts and its reusable test actions directly, without bddgen.
const { Given, Then } = createBdd();

Given('I am logged into JD Edwards', async ({ page }) => {
  await new JdeSession(page).login();
});

Given('the JDE dashboard is displayed', async ({ page }) => {
  await new LoadingPage(page).verify_dashboard_loaded();
});

Then('the main JDE dashboard is displayed', async ({ page }) => {
  await new LoadingPage(page).verify_dashboard_loaded();
});
