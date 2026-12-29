// File role: Binds OTC48 BDD steps to workflow code in loading.step.ts.

import { createBdd } from 'playwright-bdd';
import { LoadingPage } from '../utils/loading';

// Optional BDD adapter for a shell-level wait. Form actions also wait inside the application iframe.
const { Then } = createBdd();

Then('JDE has finished loading', async ({ page }) => {
  await new LoadingPage(page).wait_for_idle();
});
