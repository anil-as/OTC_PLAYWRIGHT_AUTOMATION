/** Authentication and isolated JDE session lifecycle for reusable workflow setup. */
import { test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { LoginPage } from '../utils/Login';
import { LoadingPage } from '../utils/Loading';

// JDE_URL can override the recorded development environment without changing code.
const defaultLoginUrl =
  'http://erpwebdeva22.oildri.com:83/jde/E1Menu.maf?RENDER_MAFLET=E1Menu&jdeowpBackButtonProtect=PROTECTED';

/** Authenticate the supplied Playwright page; the caller keeps that page for subsequent actions. */
export class JdeSession {
  constructor(private readonly page: Page) {}

  async login(session: 'primary' | 'secondary' | 'third' = 'primary') {
    // Read credentials only at execution time. Never store them in features or test data.
    const credentialPrefix = session === 'third' ? 'JDE_THIRD' : 'JDE_SECONDARY';
    const secondaryUser = session !== 'primary' ? process.env[`${credentialPrefix}_USER_ID`] : undefined;
    const secondaryPassword = session !== 'primary' ? process.env[`${credentialPrefix}_PASSWORD`] : undefined;
    if (Boolean(secondaryUser) !== Boolean(secondaryPassword)) {
      throw new Error(`Set both ${credentialPrefix}_USER_ID and ${credentialPrefix}_PASSWORD, or leave both empty to reuse the main credentials.`);
    }
    const userId = secondaryUser || process.env.JDE_USER_ID;
    const password = secondaryPassword || process.env.JDE_PASSWORD;
    if (!userId || !password) {
      // Fail before contacting JDE when the local environment or CI secrets are missing.
      throw new Error('Set JDE_USER_ID and JDE_PASSWORD before running the JDE workflow.');
    }

    const loginPage = new LoginPage(this.page);
    try {
      await loginPage.navigate(process.env.JDE_URL || defaultLoginUrl);
      await loginPage.login(userId, password);
      // The login and dashboard can share a URL; a visible dashboard control proves success.
      await loginPage.verifyDashboardLoaded();
    } catch (error) {
      // Extra contexts close during workflow cleanup, before Playwright captures
      // the fixture page. Preserve the failing session rather than the main dashboard.
      const visibleText = await this.page.locator('body').innerText({ timeout: 2_000 }).catch(() => 'Page unavailable');
      const redact = (value: string) => [password, userId].reduce((text, secret) => text.split(secret).join('[redacted]'), value);
      const details = redact(`${session} session login failed.\n${visibleText.slice(0, 12_000)}`);
      console.error(`[JDE Login] ${details}`);
      try {
        await test.info().attach(`${session}-login-failure`, { body: details, contentType: 'text/plain' });
        const screenshot = await this.page.screenshot({
          mask: [this.page.locator('input, textarea')], timeout: 5_000,
        });
        await test.info().attach(`${session}-login-screen`, { body: screenshot, contentType: 'image/png' });
      } catch {
        // Diagnostic capture must never replace the original login failure.
      }
      throw new Error(`JDE ${session} session did not complete login. See ${session}-login-failure and ${session}-login-screen attachments.`, { cause: error });
    }
  }
}

/** Own an isolated JDE shell for lot hold removal. */
export class ThirdSession {
  private context?: BrowserContext;
  private shell?: Page;
  private startup?: Promise<void>;
  private closing = false;

  async start(browser: Browser) {
    if (this.context || this.startup) throw new Error('The third JDE session is already started.');
    this.closing = false;
    this.startup = this.open(browser);
    try { await this.startup; }
    finally { this.startup = undefined; }
  }

  private async open(browser: Browser) {
    const context = await browser.newContext();
    if (this.closing) {
      await context.close();
      throw new Error('Third JDE session closed during startup.');
    }
    this.context = context;
    context.setDefaultTimeout(30_000);
    context.setDefaultNavigationTimeout(60_000);
    try {
      this.shell = await context.newPage();
      await new JdeSession(this.shell).login('third');
      if (this.closing) throw new Error('Third JDE session closed during startup.');
      console.info('[Third Session] Logged in and ready for lot hold removal.');
    } catch (error) {
      await context.close().catch(() => {});
      this.context = undefined;
      this.shell = undefined;
      throw error;
    }
  }

  getPage(): Page {
    if (!this.shell || this.shell.isClosed()) throw new Error('Start the third JDE session first.');
    return this.shell;
  }

  async verifyReady() {
    await new LoadingPage(this.getPage()).verifyDashboardLoaded();
  }

  verifyClosed() {
    if (this.context || this.startup) throw new Error('The temporary third JDE session must be closed after lot preparation.');
  }

  async close() {
    this.closing = true;
    try {
      await this.context?.close();
      await this.startup?.catch(() => {});
    } finally {
      this.context = undefined;
      this.shell = undefined;
    }
  }
}
