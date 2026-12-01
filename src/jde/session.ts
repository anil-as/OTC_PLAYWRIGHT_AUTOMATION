import type { Page } from '@playwright/test';
import { LoginPage } from '../pages/common/Login';

// JDE_URL can override the recorded development environment without changing code.
const defaultLoginUrl =
  'http://erpwebdeva22.oildri.com:83/jde/E1Menu.maf?RENDER_MAFLET=E1Menu&jdeowpBackButtonProtect=PROTECTED';

/** Authenticate the supplied Playwright page; the caller keeps that page for subsequent actions. */
export class JdeSession {
  constructor(private readonly page: Page) {}

  async login() {
    // Read credentials only at execution time. Never store them in features or test data.
    const userId = process.env.JDE_USER_ID;
    const password = process.env.JDE_PASSWORD;
    if (!userId || !password) {
      // Fail before contacting JDE when the local environment or CI secrets are missing.
      throw new Error('Set JDE_USER_ID and JDE_PASSWORD before running the JDE workflow.');
    }

    const loginPage = new LoginPage(this.page);
    await loginPage.navigate(process.env.JDE_URL || defaultLoginUrl);
    await loginPage.login(userId, password);
    // The login and dashboard can share a URL; a visible dashboard control proves success.
    await loginPage.verifyDashboardLoaded();
  }
}
