// File role: Binds OTC48 BDD steps to workflow code in fastpath.step.ts.

import { createBdd } from 'playwright-bdd';
import { FastpathPage } from '../utils/fastpath';

// Optional BDD sentence adapter; keep the actual navigation in the shared page object.
const { When } = createBdd();

When('I navigate to {string} using Fast Path', async ({ page }, application: string) => {
  await new FastpathPage(page).navigate_to(application);
});
