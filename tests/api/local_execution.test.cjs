// File role: Verifies local backend API behavior in local_execution.test.cjs.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const XLSX = require('xlsx');
const { create_api } = require('../../dist/server/src/app');
const { sample_workbook } = require('../../dist/server/src/workbooks');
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
test('stop requests are scoped to the active run and persist only future selected boundaries', async t => {
  let release;
  let progress;
  let control_path;
  const gate = new Promise(resolve => { release = resolve; });
  const { request } = await fixture(t, async input => {
    if (input.action !== 'workflow') return;
    control_path = input.control_path;
    progress = input.on_process;
    input.on_child({ kill() {} });
    progress(5);
    await gate;
  });
  try {
    await request('/local/login', credentials);
    const workbook_id = await upload(request);
    const started = await request('/local/runs', { workbook_id, selection: '1', confirm_live: true }, { 'Idempotency-Key': 'stop_boundary_fixture' });
    const id = started.body.job.id;
    assert.equal((await request(`/local/runs/${id}/stop`, { after_step: 5 })).status, 409);
    assert.equal((await request(`/local/runs/${id}/stop`, { after_step: 16 })).status, 400);
    assert.equal((await request('/local/runs/00000000-0000-4000-8000-000000000000/stop', { after_step: 7 })).status, 409);
    assert.equal((await request(`/local/runs/${id}/stop`, { after_step: 7 })).status, 202);
    assert.deepEqual(JSON.parse(fs.readFileSync(control_path, 'utf8')), { job_id: id, after_step: 7 });
    progress(6);
    const job = (await request(`/jobs/${id}`)).body.job;
    assert.equal(job.current_process, 6);
    assert.equal(job.stop_after_step, 7);
    assert.equal((await request(`/local/runs/${id}/stop`, { after_step: 8 })).status, 202);
    assert.equal(JSON.parse(fs.readFileSync(control_path, 'utf8')).after_step, 8);
  } finally { release(); }
});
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
  assert.equal((await request('/local/session')).body.authenticated, true);
  await api.close();
  const { ApiStore } = require('../../dist/server/src/store');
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

async function verification_fixture(t, runner, vault) {
  const { ApiStore } = require('../../dist/server/src/store');
  const { Workbooks } = require('../../dist/server/src/workbooks');
  const { LocalExecution } = require('../../dist/server/src/local_execution');
  fs.mkdirSync('test_results/api', {recursive:true});
  const directory = fs.mkdtempSync(path.resolve('test_results/api/verification_'));
  const store = new ApiStore(path.join(directory,'jobs.sqlite'));
  const workbooks = new Workbooks(store,directory);
  let now = 1000000;
  const local = new LocalExecution(store,workbooks,directory,runner,vault,() => now);
  t.after(async () => { await local.close(); store.close(); });
  const input = {workbook_id:workbooks.upload(approved_workbook(),'fixture.xlsx').id,selection:'1',date:'',date_column:'RequestedDate'};
  return {local,input,store,directory,workbooks,advance: milliseconds => { now += milliseconds; }};
}
async function settle_verification(local) {
  for(let i=0;i<100;i++) {
    if(!local.status().busy) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail('Fixture operation did not settle');
}

test('JDE environment URLs persist and the selected URL reaches login and workflow runners', async t => {
  const calls = [];
  const runner = async request => { calls.push(request); };
  const {local,input,store,directory,workbooks} = await verification_fixture(t, runner);
  assert.equal(local.status().jde_environment, 'DV');
  assert.throws(() => local.set_jde_environment('PY'), /Set the PY URL/);
  const urls = {DV:local.status().jde_url, PY:'http://jde-testing.example.test/E1Menu.maf', PD:'https://jde-production.example.test/E1Menu.maf'};
  local.set_jde_urls(urls);
  local.set_jde_environment('PY');
  assert.equal(local.status().jde_url, urls.PY);
  await local.login(credentials);
  const started = local.create(input, 'jde_environment_workflow_001');
  await settle_verification(local);
  assert.equal(started.job.status, 'completed');
  assert.deepEqual(calls.map(request => [request.action, request.jde_url]), [['login', urls.PY], ['workflow', urls.PY]]);

  const {LocalExecution} = require('../../dist/server/src/local_execution');
  const restored = new LocalExecution(store, workbooks, directory, runner);
  assert.equal(restored.status().jde_environment, 'PY');
  assert.deepEqual(restored.status().jde_urls, urls);
  await restored.close();
});

test('background checks restore encrypted credentials, obey the interval and defer during workflows', async t => {
  const calls = [];
  let finish_run; const finished = new Promise(resolve => { finish_run = resolve; });
  let finish_check; const checked = new Promise(resolve => { finish_check = resolve; });
  const {local,input,advance,store} = await verification_fixture(t, async request => {
    calls.push({action:request.action,background:request.background});
    if(request.action === 'workflow') await finished;
    if(calls.filter(call => call.action === 'login').length === 2 && request.action === 'login') await checked;
  }, {load:async()=>credentials,save:async()=>{},clear:async()=>{}});
  try {
  assert.equal(local.start_verification().verification.checking,true);
  await settle_verification(local);
  assert.equal(local.status().authenticated,true);
  assert.equal(local.status().verification.next_check_at - local.status().verification.verified_at,30*60*1000);
  await local.verify_if_due();
  assert.deepEqual(calls,[{action:'login',background:true}]);
  const run = local.create(input,'interval_workflow_01');
  advance(30*60*1000);
  await local.verify_if_due();
  assert.equal(calls.filter(call => call.action === 'login').length,1);
  finish_run(); await settle_verification(local);
  assert.equal(store.get_job(run.job.id).status,'completed');
  const checking = local.verify_if_due();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(local.status().verification.checking,true);
  assert.throws(()=>local.create(input,'during_check_002'), /operation is already running/);
  finish_check(); await checking; await settle_verification(local);
  assert.equal(local.status().authenticated,true);
  assert.deepEqual(calls,[{action:'login',background:true},{action:'workflow',background:undefined},{action:'login',background:true}]);
  assert.equal(JSON.stringify(local.status()).includes(credentials.password),false);
  local.prepare_close(); advance(30*60*1000); await local.verify_if_due();
  assert.equal(calls.length,3);
  } finally { finish_run(); finish_check(); }
});

test('failed background verification blocks runs, keeps the vault and pauses until explicit retry', async t => {
  let reject = false; let checks = 0; let saved = {...credentials};
  const {local,input,advance} = await verification_fixture(t, async request => {
    if(request.action === 'login') { checks++; if(reject) throw new Error('private server detail'); }
    else throw new Error('Business form failed');
  }, {load:async()=>saved,save:async value=>{saved={...value};},clear:async()=>{saved=undefined;}});
  local.start_verification(); await settle_verification(local);
  const first = local.create(input,'business_failure_01'); await settle_verification(local);
  assert.equal(first.job.status,'failed');
  assert.equal(local.status().authenticated,true);
  assert.equal(checks,1);
  reject = true; advance(30*60*1000); await local.verify_if_due();
  assert.equal(local.status().authenticated,false);
  assert.match(local.status().verification.error,/Check your user ID and password/);
  assert.equal(local.status().verification.next_check_at,null);
  assert.equal(JSON.stringify(local.status()).includes('private server detail'),false);
  assert.deepEqual(saved,credentials);
  assert.throws(()=>local.create(input,'blocked_run_001'),/Sign in to JDE first/);
  advance(60*60*1000); await local.verify_if_due(); assert.equal(checks,2);
  reject = false; await local.login_saved();
  assert.equal(local.status().authenticated,true);
  assert.equal(checks,3);
  local.logout(); advance(60*60*1000); await local.verify_if_due(); assert.equal(checks,3);
});


test('selected runs validate every case and preserve inputs across an idempotent retry', async t => {
  const calls = [];
  const {request} = await fixture(t, async input => { calls.push(input); });
  await request('/local/login', credentials);
  const workbook_id = await upload(request);
  const input = {workbook_id,selection:'1,3',confirm_live:true,steps:[8],runtime_inputs:[{test_no:'1',order_number:'123'}]};
  const headers = {'Idempotency-Key':'selected_request_001'};
  assert.equal((await request('/local/runs',input,headers)).status,400);
  assert.equal(calls.length,1);
  input.runtime_inputs.push({test_no:'3',order_number:'456'});
  const started = await request('/local/runs',input,headers);
  assert.equal(started.status,202);
  assert.equal((await request('/local/runs',input,headers)).body.job.id,started.body.job.id);
  assert.deepEqual(calls[1].input.steps,[8]);
  assert.deepEqual(calls[1].input.runtime_inputs.map(row => row.order_number),['123','456']);
  input.runtime_inputs[1].order_number = '789';
  assert.equal((await request('/local/runs',input,headers)).status,409);
  assert.equal(calls.length,2);
});


test('connection verification retries only the read-only probe three times and aborts before login', async t => {
  const { createServer } = require('node:http');
  const { create_playwright_runner } = require('../../dist/server/src/local_execution');
  let probes = 0;
  const server = createServer((request, response) => { probes++; response.writeHead(503); response.end(); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const messages = [];
  const runner = create_playwright_runner(`http://127.0.0.1:${server.address().port}/login`);
  await assert.rejects(runner({ action:'login', credentials, output_directory:'unused', on_verification: message => messages.push(message) }), /three connection retries/);
  assert.equal(probes, 4);
  assert.equal(messages.length, 4);
  assert.match(messages[3], /retry 3 of 3/);
  assert.equal(messages.some(message => message.includes('credentials')), false);
});

test('manual verification exposes progress without credentials and live results arrive before completion', async t => {
  let finish_login; const login_gate = new Promise(resolve => { finish_login = resolve; });
  let finish_run; const run_gate = new Promise(resolve => { finish_run = resolve; });
  const {local,input,store} = await verification_fixture(t, async request => {
    if(request.action === 'login') {
      assert.equal(request.background, true);
      request.on_verification('Verifying credentials'); await login_gate;
    } else {
      request.on_summary({test_no:'1',order_number:'12345',load_number:''}); await run_gate;
      return {summary:[{test_no:'1',order_number:'12345',load_number:'9876'}]};
    }
  });
  try {
    const login = local.login(credentials);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(local.status().verification.checking,true);
    assert.equal(local.status().verification.message,'Verifying credentials');
    assert.equal(JSON.stringify(local.status()).includes(credentials.password),false);
    finish_login(); await login;
    assert.equal(local.status().verification.checking,false);
    const run = local.create(input,'streamed_results_001');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(store.get_job(run.job.id).status,'running');
    assert.equal(store.get_job(run.job.id).summary[0].order_number,'12345');
    finish_run(); await settle_verification(local);
    assert.equal(store.get_job(run.job.id).summary[0].load_number,'9876');
  } finally {finish_login();finish_run();}
});
