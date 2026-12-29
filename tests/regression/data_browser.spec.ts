// File role: Verifies simulated OTC workflow behavior in data_browser.spec.ts.

import { test, expect, type Browser } from '@playwright/test';
import { ThirdSession } from '../../src/common/session';

test('keeps an isolated third JDE session ready without opening Data Browser', async ({ browser, context }) => {
  await context.addCookies([{ name: 'mainSession', value: 'main-only', url: 'http://jde.test' }]);
  const keys = ['JDE_URL', 'JDE_THIRD_USER_ID', 'JDE_THIRD_PASSWORD'] as const;
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.JDE_URL = 'http://jde.test/login';
  process.env.JDE_THIRD_USER_ID = 'mock-third-user';
  process.env.JDE_THIRD_PASSWORD = 'mock-third-password';
  let query_requests = 0;
  const routed_browser: Browser = new Proxy(browser, {
    get(target, property) {
      if (property === 'newContext') return async () => {
        const third_context = await browser.newContext();
        await third_context.route('http://jde.test/**', async route => {
          const url = route.request().url();
          if (url.endsWith('/query')) query_requests++;
          const popup = `
            <input type="checkbox" id="table">
            <input id="tableName" value="">
            <input id="dataSource" value="default-source">
            <button id="ok">OK</button>
            <script>document.getElementById('ok').onclick = () => window.open('/query');</script>
          `;
          const login = `
            <label>User ID<input></label><label>Password<input type="password"></label>
            <button id="login">Sign In</button>
            <script>
              document.getElementById('login').onclick = () => {
                window.logged_in_user = document.querySelector('input').value;
                document.body.innerHTML = '<button id="drop_mainmenu">Menu</button>' +
                  '<label>Fast Path<input id="fastpath"></label>';
                document.getElementById('fastpath').onkeydown = event => {
                  if (event.key === 'Enter') window.open('/databrowser');
                };
              };
            </script>
          `;
          await route.fulfill({ status: 200, contentType: 'text/html', body: url.endsWith('/databrowser') ? popup : login });
        });
        return third_context;
      };
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const session = new ThirdSession();
  try {
    await session.start(routed_browser);
    const shell = session.get_page();
    await session.verify_ready();
    expect(shell.context()).not.toBe(context);
    expect((await shell.context().cookies()).some(cookie => cookie.name === 'mainSession')).toBe(false);
    expect(shell.context().pages()).toHaveLength(1);
    expect(await shell.evaluate(() => (window as unknown as { logged_in_user: string }).logged_in_user)).toBe('mock-third-user');
    await expect(shell.getByRole('textbox', { name: 'Fast Path' })).toHaveValue('');
    expect(query_requests).toBe(0);
    expect(session.get_page()).toBe(shell);
    await session.close();
    expect(shell.isClosed()).toBe(true);
    expect(() => session.get_page()).toThrow('Start the third JDE session first');
  } finally {
    await session.close();
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test('closes a third context even when cleanup starts before its creation finishes', async ({ browser }) => {
  const context = await browser.newContext();
  let release_context!: () => void;
  const gate = new Promise<void>(resolve => { release_context = resolve; });
  const delayed_browser = new Proxy(browser, {
    get(target, property) {
      if (property === 'newContext') return async () => { await gate; return context; };
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const session = new ThirdSession();
  const started = session.start(delayed_browser).then(() => null, error => error);
  const closed = session.close();
  release_context();
  await closed;
  expect(String(await started)).toContain('closed during startup');
  expect(browser.contexts()).not.toContain(context);
  expect(() => session.get_page()).toThrow('Start the third JDE session first');
});
