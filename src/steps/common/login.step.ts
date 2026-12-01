import { createBdd } from 'playwright-bdd';
import { JdeSession } from '../../jde/session';

// Optional BDD adapter for the reference feature. Current npm commands execute
// fullworkflow.test.ts and its reusable test actions directly, without bddgen.
const { Given } = createBdd();

Given('I am logged into JD Edwards', async ({ page }) => {
  await new JdeSession(page).login();
});
