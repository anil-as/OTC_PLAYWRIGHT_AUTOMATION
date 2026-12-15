const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { create_api } = require('../dist/api/app.js');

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
    const child = spawn(path.resolve('release/desktop_demo/otc_automation_demo.exe'), ['--smoke_test', report_path, '--server_url', server_url], { windowsHide: true });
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
  await api.close();
  const offline = await run_desktop('offline.json', base_url);
  assert.equal(offline.exit_code, 1);
  assert.equal(offline.report.success, false);
  assert.match(offline.report.detail, /Cannot connect/);
});
