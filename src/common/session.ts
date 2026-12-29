// File role: Provides shared Playwright and JDE foundation behavior in session.ts.

/** Authentication and isolated JDE session lifecycle for reusable workflow setup. */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { LoginPage } from '../utils/login';
import { LoadingPage } from '../utils/loading';

// JDE_URL can override the recorded development environment without changing code.
import { jde_login_url as default_login_url } from '../config/jde';

/** Authenticate the supplied Playwright page; the caller keeps that page for subsequent actions. */
// Shared: Yes — workflow entry points use this for consistent JDE authentication.
export class JdeSession {
  constructor(private readonly page: Page) {}

  /** Verify the configured JDE login controls without filling credentials or signing in. */
  async verify_login_page() {
    const response = await this.page.goto(process.env.JDE_URL || default_login_url);
    if (!response?.ok()) throw new Error(`JDE login page request did not succeed: HTTP ${response?.status() ?? 'unavailable'}.`);
    await new LoadingPage(this.page).wait_for_idle();
    await expect(this.page.getByRole('textbox', { name: 'User ID', exact: true })).toBeVisible();
    await expect(this.page.getByRole('textbox', { name: 'Password', exact: true })).toBeVisible();
    await expect(this.page.getByRole('button', { name: 'Sign In', exact: true })).toBeVisible();
  }

  /** Authenticate the selected session using its configured credentials and require the dashboard. */
  async login(session: 'primary' | 'secondary' | 'third' = 'primary') {
    // Read credentials only at execution time. Never store them in features or test data.
    const credential_prefix = session === 'third' ? 'JDE_THIRD' : 'JDE_SECONDARY';
    const secondary_user = session !== 'primary' ? process.env[`${credential_prefix}_USER_ID`] : undefined;
    const secondary_password = session !== 'primary' ? process.env[`${credential_prefix}_PASSWORD`] : undefined;
    if (Boolean(secondary_user) !== Boolean(secondary_password)) {
      throw new Error(`Set both ${credential_prefix}_USER_ID and ${credential_prefix}_PASSWORD, or leave both empty to reuse the main credentials.`);
    }
    const user_id = secondary_user || process.env.JDE_USER_ID;
    const password = secondary_password || process.env.JDE_PASSWORD;
    if (!user_id || !password) {
      // Fail before contacting JDE when the local environment or CI secrets are missing.
      throw new Error('Set JDE_USER_ID and JDE_PASSWORD before running the JDE workflow.');
    }

    const login_page = new LoginPage(this.page);
    try {
      await login_page.navigate(process.env.JDE_URL || default_login_url);
      await login_page.login(user_id, password);
      // The login and dashboard can share a URL; a visible dashboard control proves success.
      await login_page.verify_dashboard_loaded();
    } catch (error) {
      if (process.env.OTC48_DESKTOP_MODE === '1') {
        const cause = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        const visible_text = await this.page.locator('body').innerText({ timeout: 2_000 }).catch(() => 'Page unavailable');
        const redact = (value: string) => [password, user_id].reduce((text, secret) => text.split(secret).join('[redacted]'), value);
        const details = redact(`JDE ${session} sign-in failed. Cause: ${cause}\nVisible page: ${visible_text.slice(0, 4_000)}`);
        throw new Error(details);
      }
      // Extra contexts close during workflow cleanup, before Playwright captures
      // the fixture page. Preserve the failing session rather than the main dashboard.
      const visible_text = await this.page.locator('body').innerText({ timeout: 2_000 }).catch(() => 'Page unavailable');
      const redact = (value: string) => [password, user_id].reduce((text, secret) => text.split(secret).join('[redacted]'), value);
      const details = redact(`${session} session login failed.\n${visible_text.slice(0, 12_000)}`);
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

/** Own an isolated third JDE shell for a temporary workflow task. */
// Shared: Yes — reuse this isolated-session lifecycle when a workflow needs a temporary session.
export class ThirdSession {
  private context?: BrowserContext;
  private shell?: Page;
  private startup?: Promise<void>;
  private closing = false;

  /** Start login in an isolated context, rejecting overlapping starts. */
  async start(browser: Browser) {
    if (this.context || this.startup) throw new Error('The third JDE session is already started.');
    this.closing = false;
    this.startup = this.open(browser);
    try { await this.startup; }
    finally { this.startup = undefined; }
  }

  /** Create an isolated browser context and authenticate; clean up if initialization fails. */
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
      console.info('[Third Session] Logged in and ready.');
    } catch (error) {
      await context.close().catch(() => {});
      this.context = undefined;
      this.shell = undefined;
      throw error;
    }
  }

  /** Return the owned session page, rejecting access before initialization. */
  get_page(): Page {
    if (!this.shell || this.shell.isClosed()) throw new Error('Start the third JDE session first.');
    return this.shell;
  }

  /** Verify dashboard readiness on the initialized session page. */
  async verify_ready() {
    await new LoadingPage(this.get_page()).verify_dashboard_loaded();
  }

  /** Assert that the isolated session has completed cleanup. */
  verify_closed() {
    if (this.context || this.startup) throw new Error('The temporary third JDE session must be closed after lot preparation.');
  }

  /** Close the owned context and settle pending startup before releasing session references. */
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
