const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const XLSX = require('xlsx');
const { create_api } = require('../../dist/api/app');
const { sample_workbook } = require('../../dist/api/workbooks');
const token = 'local-execution-fixture-token-not-a-secret';
async function fixture(t, runner, credential_vault) {
  fs.mkdirSync('test_results/api', { recursive: true });
  const directory = fs.mkdtempSync(path.resolve('test_results/api/local_'));
  const api = create_api({ data_directory: directory, token, local_runner: runner, credential_vault });
  api.server.listen(0, '127.0.0.1'); await once(api.server, 'listening');
  t.after(() => api.close());
  const url = `http://127.0.0.1:${api.server.address().port}`;
  const request = async (route, body, extra = {}) => {
    const response = await fetch(url + route, { method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...extra },
      body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  return { api, directory, request };
}
function approved_workbook() {
  const book = XLSX.read(sample_workbook(), { type: 'buffer' });
  for (const sheet of Object.values(book.Sheets)) for (const cell of Object.values(sheet)) {
    if (cell && typeof cell === 'object' && typeof cell.v === 'string') cell.v = cell.v.replaceAll('DEMO', 'FIXTURE');
  }
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}
async function upload(request, body = approved_workbook()) {
  return (await request('/workbooks', body, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'X-Workbook-Name': 'fixture.xlsx' })).body.workbook.id;
}
const credentials = { user_id: 'fixture_user', password: 'fixture_password_not_real' };
test('local execution requires verified credentials, confirmation and approved data; duplicate keys never replay live work', async t => {
  let release_run; const run_done = new Promise(resolve => release_run = resolve);
  const calls = [];
  const { api, request, directory } = await fixture(t, async input => { calls.push(input.action); if (input.action === 'workflow') await run_done; });
  const workbook_id = await upload(request);
  const input = { workbook_id, selection: '1', confirm_live: true };
  const headers = { 'Idempotency-Key': 'fixed_request_001' };
  assert.equal((await request('/local/runs', input, headers)).status, 401);
  assert.equal((await request('/local/login', credentials)).status, 200);
  assert.equal((await request('/local/runs', { workbook_id }, headers)).status, 400);
  const sample_id = await upload(request, sample_workbook());
  assert.equal((await request('/local/runs', { ...input, workbook_id: sample_id }, headers)).status, 422);
  const started = await request('/local/runs', input, headers);
  assert.equal(started.status, 202);
  assert.equal((await request('/local/runs', input, headers)).body.job.id, started.body.job.id);
  assert.equal((await request('/local/runs', { ...input, selection: '2' }, headers)).status, 409);
  assert.equal((await request('/local/requests/fixed_request_001')).body.job.id, started.body.job.id);
  assert.equal((await request('/local/prepare_close', {})).status, 409);
  assert.equal((await request('/local/login', credentials)).status, 409);
  assert.equal((await request(`/jobs/${started.body.job.id}/cancel`, {})).status, 409);
  release_run();
  for (let i = 0; i < 50; i++) {
    if ((await request(`/jobs/${started.body.job.id}`)).body.job.status === 'completed') break;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  const job = (await request(`/jobs/${started.body.job.id}`)).body.job;
  assert.equal(job.status, 'completed'); assert.equal(job.result.simulated, false);
  assert.equal(job.result.report_completion_verified, false);
  assert.deepEqual(calls, ['login','workflow']);
  assert.equal((await request('/local/prepare_close', {})).status, 200);
  assert.equal((await request('/local/login', credentials)).status, 409);
  await api.close();
  for (const name of ['jobs.sqlite','jobs.sqlite-wal']) if (fs.existsSync(path.join(directory,name))) {
    assert.equal(fs.readFileSync(path.join(directory,name)).includes(Buffer.from(credentials.password)), false);
  }
});
test('failed login does not authenticate and failed business work is never retried or resumed', async t => {
  let reject_login = true; let calls = 0;
  const { api, request, directory } = await fixture(t, async input => {
    if (input.action === 'login' && reject_login) throw new Error('fake rejection');
    if (input.action === 'workflow') { calls++; throw new Error('submission response lost'); }
  });
  assert.equal((await request('/local/login', credentials)).status, 422);
  assert.equal((await request('/local/session')).body.authenticated, false);
  reject_login = false; await request('/local/login', credentials);
  const workbook_id = await upload(request);
  const input = { workbook_id, selection: '1', confirm_live: true };
  const headers = { 'Idempotency-Key': 'failed_request_01' };
  const first = await request('/local/runs', input, headers);
  await new Promise(resolve => setTimeout(resolve, 30));
  const repeated = await request('/local/runs', input, headers);
  assert.equal(repeated.body.job.status, 'failed'); assert.equal(calls, 1);
  assert.equal((await request('/local/session')).body.authenticated, false);
  await api.close();
  const { ApiStore } = require('../../dist/api/store');
  const store = new ApiStore(path.join(directory, 'jobs.sqlite'));
  const job = store.get_job(first.body.job.id); job.status = 'running'; store.update_job(job, 'Fixture interrupted process'); store.close();
  const restarted = create_api({ data_directory: directory, token, local_runner: async () => { calls++; } });
  restarted.start_queue(); await restarted.close();
  const recovered = new ApiStore(path.join(directory, 'jobs.sqlite'));
  assert.equal(recovered.get_job(job.id).status, 'interrupted'); recovered.close();
  assert.equal(calls, 1);
});


test('saved credentials are opt-in, never returned and replaced only after successful verification', async t => {
  let saved; let saves = 0;
  const vault = { load: async () => saved, save: async value => { saved = { ...value }; saves++; }, clear: async () => { saved = undefined; } };
  const { request } = await fixture(t, async input => { if (input.credentials.password === 'wrong') throw new Error('Rejected'); }, vault);
  await request('/local/login', { ...credentials, remember: true });
  assert.equal(saves, 1);
  const status = (await request('/local/saved_credentials')).body;
  assert.equal(status.available, true); assert.equal(status.user_id, credentials.user_id);
  assert.equal(JSON.stringify(status).includes(credentials.password), false);
  await request('/local/logout', {});
  assert.equal((await request('/local/session')).body.authenticated, false);
  assert.equal((await request('/local/login', { user_id: 'replacement', password: 'wrong', remember: true })).status, 422);
  assert.equal(saved.user_id, credentials.user_id); assert.equal(saves, 1);
  await request('/local/login_saved', {});
  assert.equal((await request('/local/session')).body.authenticated, true);
  await request('/local/logout', {});
  await request('/local/login', { user_id: 'replacement', password: 'replacement_password', remember: true });
  assert.equal(saved.user_id, 'replacement');
  await request('/local/logout', {});
  await request('/local/login', { ...credentials, remember: false });
  assert.equal((await request('/local/saved_credentials')).body.available, false);
});

test('native workbook source is restricted, refresh reads edits and settings survive service restart', async t => {
  const { api, directory, request } = await fixture(t, async () => {});
  const source = path.join(directory, 'editable_fixture.xlsx');
  fs.writeFileSync(source, approved_workbook());
  const selected = await request('/local/workbook_source', {file_path:source});
  assert.equal(selected.status, 200);
  const original = selected.body.workbook;
  assert.equal((await request('/local/workspace')).body.file_path, source);
  const address = `http://127.0.0.1:${api.server.address().port}`;
  const root = await fetch(address);
  const cookie = root.headers.get('set-cookie').split(';')[0];
  const denied = await fetch(address + '/local/workbook_source', {method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({file_path:source})});
  assert.equal(denied.status,403);
  const book = XLSX.read(approved_workbook(), {type:'buffer'});
  book.Sheets.Header.C2.v = 'EDITED_CUSTOMER';
  fs.writeFileSync(source, XLSX.write(book,{type:'buffer',bookType:'xlsx'}));
  await request('/local/login',credentials);
  assert.equal((await request('/local/runs',{workbook_id:original.id,selection:'1',confirm_live:true},{'Idempotency-Key':'changed_source_001'})).status,422);
  const refreshed = await request('/local/refresh_workbook',{});
  assert.equal(refreshed.status,200);
  assert.notEqual(refreshed.body.workbook.sha256, original.sha256);
  assert.equal(refreshed.body.file_path,source);
  await request('/local/workspace',{workbook_id:refreshed.body.workbook.id,selection:'2'});
  await api.close();
  api.close = async () => {};
  const restored = create_api({data_directory:directory,token,local_runner:async()=>{}});
  restored.server.listen(0,'127.0.0.1'); await once(restored.server,'listening');
  t.after(()=>restored.close());
  const state = await (await fetch(`http://127.0.0.1:${restored.server.address().port}/local/workspace`,{headers:{Authorization:`Bearer ${token}`}})).json();
  assert.equal(state.file_path,source); assert.equal(state.input.selection,'2');
  fs.unlinkSync(source);
  const unavailable = await fetch(`http://127.0.0.1:${restored.server.address().port}/local/refresh_workbook`,{method:'POST',headers:{Authorization:`Bearer ${token}`}});
  assert.equal(unavailable.status,422);
});
