// File role: Provides a local developer convenience in api_demo.cjs.

// Development client for the local simulation API. It never sends JDE credentials.
const { readFileSync: read_file_sync } = require('node:fs');
const { resolve, join } = require('node:path');
const { randomUUID: random_uuid } = require('node:crypto');

async function main() {
  const port = Number(process.env.OTC48_API_PORT || '4310');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid OTC48_API_PORT.');
  const directory = resolve(process.env.OTC48_API_DATA_DIRECTORY || 'api_data');
  const token = process.env.OTC48_API_TOKEN || read_file_sync(join(directory, 'api_token'), 'utf8').trim();
  const base_url = `http://127.0.0.1:${port}`;
  async function request(route, options = {}) {
    const response = await fetch(base_url + route, {
      ...options, headers: { Authorization: `Bearer ${token}`, ...options.headers }, signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const body = await response.json();
      throw new Error(`HTTP ${response.status}: ${body.error?.message || 'Request failed'}`);
    }
    return response;
  }
  const json_request = async (route, body, headers = {}) => (await request(route, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  })).json();

  const sample = await request('/workbooks/template');
  const uploaded = await (await request('/workbooks', {
    method: 'POST', headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'X-Workbook-Name': 'sample.xlsx' },
    body: Buffer.from(await sample.arrayBuffer()),
  })).json();
  const input = { workbook_id: uploaded.workbook.id, selection: '1,3', date: '2026-12-15' };
  const preview = await json_request(`/workbooks/${input.workbook_id}/preview`, input);
  console.log('Selected simulated cases:', preview.cases.map(entry => entry.test_no).join(', '));
  // Submit once. If acknowledgement is lost, do not create another request automatically.
  const key = random_uuid();
  console.log('Submission key:', key);
  const created = await json_request('/jobs', input, { 'Idempotency-Key': key });
  console.log('Simulation job:', created.job.id);
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const { job } = await (await request(`/jobs/${created.job.id}`)).json();
    if (job.status === 'completed') {
      console.log(JSON.stringify({ job_id: job.id, status: job.status, result: job.result }, null, 2));
      return;
    }
    if (!['queued', 'running'].includes(job.status)) throw new Error(`Simulation ended with status ${job.status}.`);
    await new Promise(resolve_delay => setTimeout(resolve_delay, 200));
  }
  throw new Error(`Polling timed out; inspect job ${created.job.id}. No new job was submitted.`);
}

main().catch(error => {
  console.error(error.message);
  console.error('Start the local service first with npm run api_start.');
  process.exitCode = 1;
});
