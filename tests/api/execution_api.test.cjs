// File role: Verifies local backend API behavior in execution_api.test.cjs.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const http = require('node:http');
const XLSX = require('xlsx');
const { create_api } = require('../../dist/server/src/app.js');
const { sample_workbook } = require('../../dist/server/src/workbooks.js');
const { ApiStore } = require('../../dist/server/src/store.js');

const token = 'local-test-token-that-is-not-a-real-credential';
const excel_type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const artifact_root = path.resolve('test_results/api');

test('in-app edits create validated snapshots without changing the original workbook', async () => {
  fs.mkdirSync(artifact_root, { recursive: true });
  const directory = fs.mkdtempSync(path.join(artifact_root, 'editor_'));
  const { Workbooks } = require('../../dist/server/src/workbooks.js');
  const store = new ApiStore(path.join(directory, 'store.sqlite'));
  try {
    const workbooks = new Workbooks(store, directory);
    const initial = workbooks.upload(sample_workbook(), 'sample.xlsx');
    const edited = workbooks.edit(initial.id, { edits: [{ sheet: 'Header', cell: 'E2', value: '=literal text' }] });
    assert.notEqual(edited.id, initial.id);
    assert.equal(workbooks.sheets(initial.id).sheets[0].rows[1][4], 'DEMO_1');
    assert.equal(workbooks.sheets(edited.id).sheets[0].rows[1][4], '=literal text');
    assert.throws(() => workbooks.edit(initial.id, { edits: [{ sheet: 'Header', cell: 'C2', value: '' }] }), /SoldTo|Header/i);
    assert.throws(() => workbooks.edit(initial.id, { edits: [{ sheet: '../other', cell: 'A2', value: '1' }] }), /Invalid sheet/);
    assert.throws(() => workbooks.edit(initial.id, { edits: [{ sheet: 'Header', cell: 'ZZZ9999', value: '1' }] }), /editor limits/);
    assert.equal(workbooks.sheets(initial.id).sheets[0].rows[1][0], '1');
  } finally { store.close(); }
});

async function start_api(directory, step_delay_ms = 0) {
  const api = create_api({ data_directory: directory, token, step_delay_ms });
  api.server.listen(0, '127.0.0.1');
  await once(api.server, 'listening');
  api.start_queue();
  const base_url = `http://127.0.0.1:${api.server.address().port}`;
  async function request(route, options = {}) {
    const response = await fetch(base_url + route, {
      ...options, headers: { Authorization: `Bearer ${token}`, ...options.headers },
    });
    return { status: response.status, body: await response.json() };
  }
  const json_request = (route, body, headers = {}) => request(route, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const upload = (body = sample_workbook(), name = 'sample.xlsx') => request('/workbooks', {
    method: 'POST', headers: { 'Content-Type': excel_type, 'X-Workbook-Name': name }, body,
  });
  return { ...api, request, json_request, upload, base_url };
}

async function fixture(t, step_delay_ms = 0) {
  fs.mkdirSync(artifact_root, { recursive: true });
  const directory = fs.mkdtempSync(path.join(artifact_root, 'execution_'));
  const api = await start_api(directory, step_delay_ms);
  t.after(async () => {
    await api.close();
    const resolved = path.resolve(directory);
    assert.equal(path.dirname(resolved), artifact_root);
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  return { ...api, directory };
}

async function wait_for(api, id, status) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const response = await api.request(`/jobs/${id}`);
    if (response.body.job.status === status) return response.body.job;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail(`Job did not reach ${status}`);
}

test('requires a bearer token, rejects browser origins and exposes simulation health', async t => {
  const api = await fixture(t);
  const health = await fetch(api.base_url + '/health').then(r => r.json());
  assert.equal(health.live_execution, false);
  assert.equal((await fetch(api.base_url + '/jobs')).status, 401);
  assert.equal((await api.request('/jobs', { headers: { Origin: 'https://untrusted.example' } })).status, 403);
  assert.equal((await api.request('/jobs')).status, 200);
  const screen = await fetch(api.base_url + '/');
  assert.equal(screen.status, 200);
  const cookie = screen.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(screen.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal((await screen.text()).includes(token), false);
  const browser_headers = { Cookie: cookie.split(';')[0], Origin: api.base_url };
  assert.equal((await fetch(api.base_url + '/jobs', { headers: browser_headers })).status, 200);
  assert.equal((await fetch(api.base_url + '/jobs', { headers: { ...browser_headers, Origin: 'https://untrusted.example' } })).status, 403);
  assert.equal((await fetch(api.base_url + '/', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  const untrusted_host_status = await new Promise((resolve, reject) => {
    http.get(api.base_url + '/', { headers: { Host: 'untrusted.example' } }, response => {
      response.resume();
      resolve(response.statusCode);
    }).on('error', reject);
  });
  assert.equal(untrusted_host_status, 403);
  assert.throws(() => create_api({ data_directory: api.directory, token }), /already owns/);
});

test('generates a fictional workbook and previews ranges, selections and dates using the shared reader', async t => {
  const api = await fixture(t);
  const template = await fetch(api.base_url + '/workbooks/template', { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(template.status, 200);
  const uploaded = await api.upload(Buffer.from(await template.arrayBuffer()));
  assert.equal(uploaded.status, 201);
  assert.equal(uploaded.body.workbook.case_count, 3);
  assert.equal('file_path' in uploaded.body.workbook, false);
  const id = uploaded.body.workbook.id;
  const preview = await api.json_request(`/workbooks/${id}/preview`, { selection: '1,2-3', date: '2026-12-15' });
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.body.cases.map(c => c.test_no), ['1', '2', '3']);
  assert.equal((await api.json_request(`/workbooks/${id}/preview`, { selection: '1,1' })).status, 422);
  assert.equal((await api.json_request(`/workbooks/${id}/preview`, { date: '2026-12-16' })).status, 422);
  assert.equal((await api.json_request(`/workbooks/${id}/preview`, { mode: 'live' })).status, 400);
  assert.equal((await api.json_request(`/workbooks/${id}/preview`, { workbook_id: randomUUID() })).status, 400);
});

test('rejects corrupt, oversized and path-bearing uploads and removes invalid files', async t => {
  const api = await fixture(t);
  assert.equal((await api.upload(Buffer.from('not an xlsx file'))).status, 400);
  assert.equal((await api.upload(sample_workbook(), '../escape.xlsx')).status, 400);
  const oversized = await api.upload(Buffer.alloc(5 * 1024 * 1024 + 1));
  assert.equal(oversized.status, 413);
  const book = XLSX.read(sample_workbook(), { type: 'buffer' });
  book.Sheets.Others.C2.v = '';
  const invalid = await api.upload(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
  assert.equal(invalid.status, 422);
  assert.match(invalid.body.error.message, /SealNumber/);
  assert.deepEqual(fs.readdirSync(path.join(api.directory, 'uploads')), []);
  const malformed = await api.request('/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'malformed_request' }, body: '{bad' });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.body.error.code, 'invalid_json');
});

test('persists simulated results and cursor events while deduplicating submissions', async t => {
  const api = await fixture(t);
  const id = (await api.upload()).body.workbook.id;
  const input = { workbook_id: id, selection: '1,3' };
  const headers = { 'Idempotency-Key': 'request_0001' };
  const created = await api.json_request('/jobs', input, headers);
  assert.equal(created.status, 202);
  const job_id = created.body.job.id;
  const retry = await api.json_request('/jobs', input, headers);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.job.id, job_id);
  assert.equal(retry.body.replayed, true);
  assert.equal((await api.json_request('/jobs', { workbook_id: id, selection: '2' }, headers)).status, 409);
  const job = await wait_for(api, job_id, 'completed');
  assert.equal(job.completed_steps, 30);
  assert.deepEqual(job.result, { simulated: true, business_transactions: 0, completed_cases: 2 });
  const events = await api.request(`/jobs/${job_id}/events`);
  assert.equal(events.body.events.length, 33);
  assert.equal((await api.request(`/jobs/${job_id}/events?after=${events.body.next_cursor}`)).body.events.length, 0);
  assert.equal((await api.request(`/jobs/${job_id}/events?after=-1`)).status, 400);
  assert.equal((await api.request(`/jobs/${job_id}/result`)).body.result.business_transactions, 0);
  assert.equal((await api.json_request(`/jobs/${job_id}/cancel`, {})).body.job.status, 'completed');
  await api.close();
  const restarted = await start_api(api.directory);
  t.after(() => restarted.close());
  assert.equal((await restarted.request(`/jobs/${job_id}`)).body.job.status, 'completed');
  assert.equal((await restarted.json_request('/jobs', input, headers)).body.job.id, job_id);
  assert.equal((await restarted.request('/jobs')).body.jobs.length, 1);
  // Close before fixture cleanup; close is deliberately idempotent.
  await restarted.close();
});

test('serializes work, cancels queued and running jobs, and never invents completed results', async t => {
  const api = await fixture(t, 100);
  const id = (await api.upload()).body.workbook.id;
  const first = (await api.json_request('/jobs', { workbook_id: id, selection: '1' }, { 'Idempotency-Key': 'first_job' })).body.job;
  await wait_for(api, first.id, 'running');
  const second = (await api.json_request('/jobs', { workbook_id: id, selection: '2' }, { 'Idempotency-Key': 'second_job' })).body.job;
  assert.equal(second.status, 'queued');
  await api.json_request(`/jobs/${second.id}/cancel`, {});
  const queued = await wait_for(api, second.id, 'cancelled');
  assert.equal(queued.completed_steps, 0);
  await api.json_request(`/jobs/${first.id}/cancel`, {});
  await wait_for(api, first.id, 'cancelled');
  assert.equal((await api.request(`/jobs/${first.id}/result`)).status, 409);
});

test('recovers an interrupted run without replay and resumes only queued simulations', async t => {
  const api = await fixture(t, 1000);
  const workbook_id = (await api.upload()).body.workbook.id;
  const created = (await api.json_request('/jobs', { workbook_id, selection: '1' }, { 'Idempotency-Key': 'interrupted_job' })).body.job;
  await wait_for(api, created.id, 'running');
  await api.close();
  const store = new ApiStore(path.join(api.directory, 'jobs.sqlite'));
  const running = store.get_job(created.id);
  running.status = 'running'; // Model a process exit before it could record shutdown.
  store.update_job(running, 'Test crash fixture.');
  const queued = { ...created, id: randomUUID(), status: 'queued', completed_steps: 0, result: null };
  store.add_job(queued, 'recovered_queue', 'fixture');
  store.close();
  const restarted = await start_api(api.directory);
  try {
    const interrupted = (await restarted.request(`/jobs/${created.id}`)).body.job;
    assert.equal(interrupted.status, 'interrupted');
    assert.equal(interrupted.result, null);
    await wait_for(restarted, queued.id, 'completed');
  } finally { await restarted.close(); }
});

test('rejects execution modes, credentials, missing keys and missing workbooks', async t => {
  const api = await fixture(t);
  const workbook_id = (await api.upload()).body.workbook.id;
  const headers = { 'Idempotency-Key': 'guarded_request' };
  for (const extra of [{ mode: 'live' }, { password: 'not-a-real-password' }, { command: 'npm test' }]) {
    assert.equal((await api.json_request('/jobs', { workbook_id, ...extra }, headers)).status, 400);
  }
  assert.equal((await api.json_request('/jobs', { workbook_id })).status, 400);
  assert.equal((await api.json_request('/jobs', { workbook_id: randomUUID() }, headers)).status, 404);
  assert.equal((await api.request(`/jobs/${randomUUID()}`)).status, 404);
  assert.equal((await api.request('/jobs')).body.jobs.length, 0);
});
