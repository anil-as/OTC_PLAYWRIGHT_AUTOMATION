import { test, type Page } from '@playwright/test';
import { JdeSession } from '../../../src/jde/session';

/** Reusable workflow action, not a separately registered Playwright test. */
export async function login(page: Page) {
  // test.step exposes a readable stage in reports without creating a new browser context.
  await test.step('Log in and wait for the JDE dashboard', async () => {
    await new JdeSession(page).login();
  });
}
