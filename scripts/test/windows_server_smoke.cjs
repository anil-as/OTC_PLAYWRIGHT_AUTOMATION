// File role: Checks packaged or release behavior in windows_server_smoke.cjs.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');

test('installer numeric arguments match the actual Windows service Create signature', () => {
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `
    $ErrorActionPreference = 'Stop'
    $method = (Get-CimClass -ClassName Win32_Service).CimClassMethods['Create']
    $source = [System.IO.File]::ReadAllText((Join-Path (Get-Location) 'server/windows/install_server.ps1'))
    foreach ($name in @('ServiceType', 'ErrorControl')) {
      if ($method.Parameters[$name].CimType -ne 'UInt8') { throw 'Unexpected Windows service signature.' }
      if ($source -notmatch ($name + '\\s*=\\s*\\[byte\\]')) { throw 'Installer argument does not match the Windows service signature.' }
    }
  `], { windowsHide: true, timeout: 15000 });
});

test('packaged Windows service handles Excel and gracefully interrupts work without replay on restart', { timeout: 60000 }, async t => {
  assert.equal(process.platform, 'win32');
  fs.mkdirSync('test_results', { recursive: true });
  const directory = fs.mkdtempSync(path.resolve('test_results/windows_server_'));
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const base_url = `http://127.0.0.1:${port}`;
  let child;
  let exit_promise;
  let token;
  t.after(async () => { if (child && child.exitCode === null) await stop(); });
  async function start() {
    child = spawn(path.resolve('release/windows_server/otc_server_service.exe'), ['--console', directory, String(port)], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
    exit_promise = once(child, 'exit');
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      assert.equal(child.exitCode, null, 'Service must remain running.');
      try {
        const response = await fetch(base_url + '/health', { signal: AbortSignal.timeout(500) });
        if (response.ok) {
          const health = await response.json();
          assert.equal(health.mode, 'simulation');
          token = fs.readFileSync(path.join(directory, 'api_token'), 'utf8').trim();
          return;
        }
      } catch {}
      await delay(100);
    }
    assert.fail('Packaged server did not become healthy within 15 seconds.');
  }
  async function stop() {
    child.stdin.end('\n');
    const timeout = setTimeout(() => child.kill(), 25000);
    try { assert.equal((await exit_promise)[0], 0, 'Service wrapper must stop cleanly.'); }
    finally { clearTimeout(timeout); }
  }
  async function request(route, options = {}) {
    return fetch(base_url + route, { ...options, headers: { Authorization: `Bearer ${token}`, ...options.headers }, signal: AbortSignal.timeout(2000) });
  }
  await start();
  assert.match(await (await fetch(base_url + '/')).text(), /Choose Excel file/);
  assert.equal((await fetch(base_url + '/jobs')).status, 401);
  const workbook_bytes = Buffer.from(await (await request('/workbooks/template')).arrayBuffer());
  const uploaded = await request('/workbooks', { method: 'POST', headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'X-Workbook-Name': 'demo.xlsx' }, body: workbook_bytes });
  assert.equal(uploaded.status, 201);
  const workbook_id = (await uploaded.json()).workbook.id;
  const preview = await request(`/workbooks/${workbook_id}/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ selection: '1,3' }) });
  assert.equal((await preview.json()).cases.length, 2);
  const created = await request('/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'windows_service_smoke' }, body: JSON.stringify({ workbook_id, selection: 'all' }) });
  assert.equal(created.status, 202);
  const job_id = (await created.json()).job.id;
  await stop();
  assert.equal(fs.existsSync(path.join(directory, 'service.lock')), false, 'Graceful stop releases the data lock.');
  await start();
  const restarted = (await (await request(`/jobs/${job_id}`)).json()).job;
  assert.equal(restarted.status, 'interrupted');
  assert.equal(restarted.result, null);
  await delay(250);
  const unchanged = (await (await request(`/jobs/${job_id}`)).json()).job;
  assert.equal(unchanged.completed_steps, restarted.completed_steps);
  assert.equal((await request(`/workbooks/${workbook_id}`)).status, 200);
  await stop();
  const log = fs.readFileSync(path.join(directory, 'server.log'), 'utf8');
  assert.equal(log.includes(token), false);
  assert.equal(log.includes('Graceful shutdown timed out'), false, 'Shutdown must release the stdin control pipe without forcing termination.');
});
