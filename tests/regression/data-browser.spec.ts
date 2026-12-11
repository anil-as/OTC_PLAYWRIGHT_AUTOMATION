import { test, expect, type Browser } from '@playwright/test';
import { ThirdSession } from '../../src/common/session';

test('keeps an isolated third JDE session ready without opening Data Browser', async ({ browser, context }) => {
  await context.addCookies([{ name: 'mainSession', value: 'main-only', url: 'http://jde.test' }]);
  const keys = ['JDE_URL', 'JDE_THIRD_USER_ID', 'JDE_THIRD_PASSWORD'] as const;
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.JDE_URL = 'http://jde.test/login';
  process.env.JDE_THIRD_USER_ID = 'mock-third-user';
  process.env.JDE_THIRD_PASSWORD = 'mock-third-password';
  let queryRequests = 0;
  const routedBrowser: Browser = new Proxy(browser, {
    get(target, property) {
      if (property === 'newContext') return async () => {
        const thirdContext = await browser.newContext();
        await thirdContext.route('http://jde.test/**', async route => {
          const url = route.request().url();
          if (url.endsWith('/query')) queryRequests++;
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
                window.loggedInUser = document.querySelector('input').value;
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
        return thirdContext;
      };
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const session = new ThirdSession();
  try {
    await session.start(routedBrowser);
    const shell = session.getPage();
    await session.verifyReady();
    expect(shell.context()).not.toBe(context);
    expect((await shell.context().cookies()).some(cookie => cookie.name === 'mainSession')).toBe(false);
    expect(shell.context().pages()).toHaveLength(1);
    expect(await shell.evaluate(() => (window as unknown as { loggedInUser: string }).loggedInUser)).toBe('mock-third-user');
    await expect(shell.getByRole('textbox', { name: 'Fast Path' })).toHaveValue('');
    expect(queryRequests).toBe(0);
    expect(session.getPage()).toBe(shell);
    await session.close();
    expect(shell.isClosed()).toBe(true);
    expect(() => session.getPage()).toThrow('Start the third JDE session first');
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
  let releaseContext!: () => void;
  const gate = new Promise<void>(resolve => { releaseContext = resolve; });
  const delayedBrowser = new Proxy(browser, {
    get(target, property) {
      if (property === 'newContext') return async () => { await gate; return context; };
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const session = new ThirdSession();
  const started = session.start(delayedBrowser).then(() => null, error => error);
  const closed = session.close();
  releaseContext();
  await closed;
  expect(String(await started)).toContain('closed during startup');
  expect(browser.contexts()).not.toContain(context);
  expect(() => session.getPage()).toThrow('Start the third JDE session first');
});
