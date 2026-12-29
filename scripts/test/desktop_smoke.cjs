// File role: Checks packaged or release behavior in desktop_smoke.cjs.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
  const { create_api } = require('../../dist/server/src/app.js');
const { verify_manifest } = require('../build/build_manifest.cjs');

test('desktop retries a window close deferred by an active update check', () => {
  const { execFileSync } = require('node:child_process');
  const helper = path.resolve('.desktop_cache/desktop_close_test.exe');
  const compiler = path.join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  execFileSync(compiler, ['/nologo', '/target:exe', '/platform:x64', '/reference:System.Windows.Forms.dll',
    `/out:${helper}`, path.resolve('scripts/test/desktop_close_test.cs')], { windowsHide: true, stdio: 'inherit' });
  execFileSync(helper, [path.resolve('release/desktop_app/otc_automation.exe')], { windowsHide: true, stdio: 'inherit', timeout: 10000 });
});

test('packaged application files match their build manifest', () => {
  const identity = verify_manifest(path.resolve('release/desktop_app'));
  assert.match(identity.commit, /^[a-f0-9]{40}$/);
});

test('Windows EXE loads the workbook UI through real WebView2 and explains unavailable service', { timeout: 300000 }, async t => {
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
    const started_at = Date.now();
    const child = spawn(path.resolve('release/desktop_app/otc_automation.exe'), ['--smoke_test', report_path, '--server_url', server_url], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout = (stdout + chunk).slice(-8000); });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-8000); });
    let timed_out = false;
    let timeout;
    let force_kill;
    let exit_code;
    let exit_signal;
    try {
      [exit_code, exit_signal] = await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('exit', (code, signal) => resolve([code, signal]));
        timeout = setTimeout(() => {
          timed_out = true;
          child.kill();
          force_kill = setTimeout(() => { if (child.exitCode === null) child.kill(); }, 5000);
        }, 90000);
      });
    } catch (error) {
      throw new Error(`Could not start desktop EXE for ${report_name}: ${error.message}`);
    } finally {
      clearTimeout(timeout);
      clearTimeout(force_kill);
    }
    const elapsed_ms = Date.now() - started_at;
    assert.ok(fs.existsSync(report_path), [
      `Desktop EXE did not produce smoke report '${report_name}'.`,
      `Exit code: ${exit_code}; signal: ${exit_signal || 'none'}; timed out: ${timed_out}; elapsed: ${elapsed_ms}ms.`,
      stdout ? `stdout: ${stdout}` : '',
      stderr ? `stderr: ${stderr}` : '',
    ].filter(Boolean).join('\n'));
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
  const { create_playwright_runner } = require('../../release/desktop_app/dist/server/src/local_execution');
  const output_directory = fs.mkdtempSync(path.resolve('test_results/desktop_login_'));
  const runner = create_playwright_runner(`http://127.0.0.1:${fixture.address().port}/login`);
  await runner({ action: 'login', credentials: { user_id: 'fixture_user', password: 'fixture_password_not_real' }, output_directory });
  await runner({ action: 'login', background: true, credentials: { user_id: 'fixture_user', password: 'fixture_password_not_real' }, output_directory: path.join(output_directory,'background') });
  assert.equal(sign_ins, 2, 'Both interactive and background login checks must reach the local fixture dashboard.');
  assert.equal(JSON.parse(fs.readFileSync(path.join(output_directory, 'execution_summary.json'))).success, true);
});
