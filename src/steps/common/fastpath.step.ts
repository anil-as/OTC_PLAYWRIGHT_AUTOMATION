import { createBdd } from 'playwright-bdd';
import { FastpathPage } from '../../pages/common/Fastpath';

// Optional BDD sentence adapter; keep the actual navigation in the shared page object.
const { When } = createBdd();

When('I navigate to {string} using Fast Path', async ({ page }, application: string) => {
  await new FastpathPage(page).navigateTo(application);
});
