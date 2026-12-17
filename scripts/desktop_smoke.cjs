const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { create_api } = require('../dist/api/app.js');
const { verify_manifest } = require('./build_manifest.cjs');

test('packaged application files match their build manifest', () => {
  const identity = verify_manifest(path.resolve('release/desktop_app'));
  assert.match(identity.commit, /^[a-f0-9]{40}$/);
});

test('Windows EXE loads the workbook UI through real WebView2 and explains unavailable service', { timeout: 90000 }, async t => {
  assert.equal(process.platform, 'win32', 'Desktop smoke tests require Windows.');
  fs.mkdirSync(path.resolve('test_results'), { recursive: true });
  const directory = fs.mkdtempSync(path.resolve('test_results/desktop_'));
  const api = create_api({ data_directory: path.join(directory, 'service'), token: 'desktop-smoke-test-token-not-a-real-credential' });
  t.after(() => api.close());
  api.server.listen(0, '127.0.0.1');
  await once(api.server, 'listening');
  const base_url = `http://127.0.0.1:${api.server.address().port}/`;
  async function run_desktop(report_name, server_url) {
    const report_path = path.join(directory, report_name);
    const child = spawn(path.resolve('release/desktop_app/otc_automation.exe'), ['--smoke_test', report_path, '--server_url', server_url], { windowsHide: true });
    const timeout = setTimeout(() => child.kill(), 35000);
    let exit_code;
    try { [exit_code] = await once(child, 'exit'); }
    finally { clearTimeout(timeout); }
    assert.ok(fs.existsSync(report_path), 'Desktop must produce a bounded smoke report.');
    return { exit_code, report: JSON.parse(fs.readFileSync(report_path, 'utf8')) };
  }
  const loaded = await run_desktop('loaded.json', base_url);
  assert.equal(loaded.exit_code, 0, loaded.report.detail);
  assert.equal(loaded.report.success, true);
  const local = await run_desktop('local.json', 'local');
  assert.equal(local.exit_code, 0, local.report.detail);
  assert.equal(fs.existsSync(path.join(directory, 'desktop_profile/local_data/service.lock')), false, 'Owned runtime must release its data lock on desktop close.');
  await api.close();
  const offline = await run_desktop('offline.json', base_url);
  assert.equal(offline.exit_code, 1);
  assert.equal(offline.report.success, false);
  assert.match(offline.report.detail, /Cannot connect/);
});


test('packaged Chromium verifies sign-in against a local JDE fixture through the root Playwright config', { timeout: 120000 }, async t => {
  const http = require('node:http');
  let sign_ins = 0;
  const fixture = http.createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html');
    if (request.url === '/dashboard') {
      sign_ins++; response.end('<button id="drop_mainmenu">Main menu</button>');
    } else response.end('<label>User ID<input aria-label="User ID"></label><label>Password<input aria-label="Password" type="password"></label><button onclick="location.href=\'/dashboard\'">Sign In</button>');
  });
  fixture.listen(0, '127.0.0.1'); await once(fixture, 'listening');
  t.after(() => new Promise((resolve, reject) => fixture.close(error => error ? reject(error) : resolve())));
  const { create_playwright_runner } = require('../release/desktop_app/dist/api/local_execution');
  const output_directory = fs.mkdtempSync(path.resolve('test_results/desktop_login_'));
  const runner = create_playwright_runner(`http://127.0.0.1:${fixture.address().port}/login`);
  await runner({ action: 'login', credentials: { user_id: 'fixture_user', password: 'fixture_password_not_real' }, output_directory });
  await runner({ action: 'login', background: true, credentials: { user_id: 'fixture_user', password: 'fixture_password_not_real' }, output_directory: path.join(output_directory,'background') });
  assert.equal(sign_ins, 2, 'Both interactive and background login checks must reach the local fixture dashboard.');
  assert.equal(JSON.parse(fs.readFileSync(path.join(output_directory, 'execution_summary.json'))).success, true);
});
