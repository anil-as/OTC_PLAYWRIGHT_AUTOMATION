// File role: Implements a local desktop backend responsibility in app.ts.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { timingSafeEqual, randomBytes } from 'node:crypto';
import { mkdirSync, openSync, closeSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ApiStore } from './store';
import { SimulatedJobs } from './jobs';
import type { CredentialVault } from './credential_vault';
import { LocalExecution, type LocalConnectionProbe, type LocalRunner } from './local_execution';
import { ApiError, Workbooks, job_input, sample_workbook } from './workbooks';
import { workbook_html, workbook_css, workbook_js, workbook_favicon } from './workbook_screen';
import { create_diagnostics_zip } from './diagnostics';

export interface ApiOptions {
  build_identity?: { version: string; commit: string; dirty: boolean };
  data_directory: string;
  token: string;
  step_delay_ms?: number;
  local_runner?: LocalRunner;
  connection_probe?: LocalConnectionProbe;
  credential_vault?: CredentialVault;
}

function read_body(request: IncomingMessage, maximum: number): Promise<Buffer> {
  return new Promise((resolve_body, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let oversized = false;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maximum) {
        if (!oversized) { oversized = true; chunks.length = 0; reject(new ApiError(413, 'body_too_large', `Request limit is ${maximum} bytes.`)); }
      } else if (!oversized) chunks.push(chunk);
    });
    request.on('end', () => { if (!oversized) resolve_body(Buffer.concat(chunks)); });
    request.on('error', reject);
    request.on('aborted', () => reject(new ApiError(400, 'request_aborted', 'Request was interrupted.')));
  });
}

async function read_json(request: IncomingMessage, maximum = 16 * 1024): Promise<unknown> {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new ApiError(415, 'unsupported_media_type', 'Use application/json.');
  }
  const body = await read_body(request, maximum);
  try { return JSON.parse(body.toString('utf8')); }
  catch { throw new ApiError(400, 'invalid_json', 'Request body is not valid JSON.'); }
}

function send_json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

/** Prevent two service processes from recovering or advancing the same serial queue. */
function acquire_lock(directory: string) {
  const file_path = join(directory, 'service.lock');
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const descriptor = openSync(file_path, 'wx', 0o600);
      writeFileSync(descriptor, String(process.pid));
      return () => { closeSync(descriptor); unlinkSync(file_path); };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const pid = Number(readFileSync(file_path, 'utf8'));
      if (!Number.isInteger(pid) || pid < 1) throw new Error('Invalid API lock file; inspect it before restarting.');
      try { process.kill(pid, 0); }
      catch (probe_error) {
        if ((probe_error as NodeJS.ErrnoException).code === 'ESRCH') { unlinkSync(file_path); continue; }
        throw probe_error;
      }
      throw new Error('An API service already owns this data directory.');
    }
  }
  throw new Error('Could not acquire API data lock.');
}

/** Create a single-user local simulation service. No route launches browsers or accepts JDE credentials. */
export function create_api(options: ApiOptions) {
  if (options.token.length < 32) throw new Error('API token must contain at least 32 characters.');
  if (options.step_delay_ms !== undefined && (!Number.isInteger(options.step_delay_ms) || options.step_delay_ms < 0)) {
    throw new Error('Simulation delay must be a nonnegative integer.');
  }
  const directory = resolve(options.data_directory);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const release_lock = acquire_lock(directory);
  let store: ApiStore;
  try { store = new ApiStore(join(directory, 'jobs.sqlite')); }
  catch (error) { release_lock(); throw error; }
  const workbooks = new Workbooks(store, directory);
  const workspace_path = join(directory, 'workspace.json');
  const read_workspace = (): { input: ReturnType<typeof job_input>; file_path: string } | null => {
    try { return JSON.parse(readFileSync(workspace_path, 'utf8')); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
  };
  const jobs = new SimulatedJobs(store, options.step_delay_ms);
  const local = options.local_runner ? new LocalExecution(store, workbooks, directory, options.local_runner, options.credential_vault, Date.now, options.connection_probe) : undefined;
  let closing = false;
  const expected_token = Buffer.from(`Bearer ${options.token}`);
  const ui_session = randomBytes(32).toString('hex');
  const matches_secret = (provided: string, expected: string) => {
    const left = Buffer.from(provided), right = Buffer.from(expected);
    return left.length === right.length && timingSafeEqual(left, right);
  };
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    void route(request, response).catch(error => {
      if (response.destroyed || response.headersSent) return;
      response.shouldKeepAlive = false;
      if (error instanceof ApiError) send_json(response, error.status, { error: { code: error.code, message: error.message } });
      else {
        console.error('API request failed:', error instanceof Error ? error.name : 'UnknownError');
        send_json(response, 500, { error: { code: 'internal_error', message: 'The request could not be completed.' } });
      }
    });
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  server.maxHeadersCount = 50;
  server.maxRequestsPerSocket = 100;

  async function route(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url || '/', 'http://localhost');
    const method = request.method;
    const local_port = request.socket.localPort;
    const host = request.headers.host?.toLowerCase();
    if (host !== `127.0.0.1:${local_port}` && host !== `localhost:${local_port}`) {
      throw new ApiError(403, 'host_not_allowed', 'Use the local service address.');
    }
    const origin = request.headers.origin;
    const same_origin = !origin || origin === `http://${host}`;
    if (!same_origin || request.headers['sec-fetch-site'] === 'cross-site') {
      throw new ApiError(403, 'origin_not_allowed', 'Cross-origin requests are not enabled.');
    }
    if (method === 'GET' && ['/', '/ui/workbook.css', '/ui/workbook.js', '/ui/favicon.svg'].includes(url.pathname)) {
      if (url.pathname === '/') response.setHeader('Set-Cookie', `otc_ui_session=${ui_session}; HttpOnly; SameSite=Strict; Path=/`);
      const asset = url.pathname === '/' ? workbook_html : url.pathname.endsWith('.css') ? workbook_css : url.pathname.endsWith('.svg') ? workbook_favicon : workbook_js;
      const type = url.pathname === '/' ? 'text/html' : url.pathname.endsWith('.css') ? 'text/css' : url.pathname.endsWith('.svg') ? 'image/svg+xml' : 'text/javascript';
      response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
      return response.end(asset);
    }
    if (method === 'GET' && url.pathname === '/health') {
      return send_json(response, 200, { status: 'ok', mode: local ? 'local' : 'simulation', live_execution: !!local, busy: local?.status().busy || false, build_identity: options.build_identity });
    }
    const supplied_token = Buffer.from(request.headers.authorization || '');
    const cookie = request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith('otc_ui_session='))?.slice('otc_ui_session='.length) || '';
    const has_ui_session = matches_secret(cookie, ui_session);
    if (!has_ui_session && (supplied_token.length !== expected_token.length || !timingSafeEqual(supplied_token, expected_token))) {
      throw new ApiError(401, 'unauthorized', 'A valid local API bearer token is required.');
    }
    if (closing) throw new ApiError(503, 'shutting_down', 'Service is shutting down.');
    if (url.pathname.startsWith('/local/')) {
      if (!local) throw new ApiError(404, 'not_available', 'Local execution is not enabled in this service.');
      if (method === 'GET' && url.pathname === '/local/workspace') {
        const workspace = read_workspace();
        return send_json(response, 200, workspace ? { ...workspace, workbook: store.get_workbook(workspace.input.workbook_id) } : {});
      }
      if (method === 'POST' && url.pathname === '/local/workspace') {
        if (local.status().busy) throw new ApiError(409, 'busy', 'Wait for the current run to finish.');
        const body = await read_json(request) as Record<string, unknown>;
        const input = job_input(body, String(body.workbook_id || ''));
        workbooks.preview(input);
        const previous = read_workspace();
        const file_path = previous?.input.workbook_id === input.workbook_id ? previous.file_path : workbooks.editable_path(input.workbook_id);
        writeFileSync(workspace_path, JSON.stringify({ input, file_path }), { mode: 0o600 });
        return send_json(response, 200, { input, file_path });
      }
      // Only the owning desktop process may register a native path; web clients cannot supply paths.
      if (method === 'POST' && url.pathname === '/local/workbook_source') {
        if (!matches_secret(request.headers.authorization || '', `Bearer ${options.token}`)) throw new ApiError(403, 'forbidden', 'Desktop access required.');
        if (local.status().busy) throw new ApiError(409, 'busy', 'Wait for the current run to finish.');
        const body = await read_json(request) as { file_path: string };
        if (typeof body.file_path !== 'string' || !/\.xlsx$/i.test(body.file_path)) throw new ApiError(400, 'invalid_workbook', 'Choose an Excel workbook.');
        const workbook = workbooks.upload_source(body.file_path);
        const input = job_input({}, workbook.id);
        writeFileSync(workspace_path, JSON.stringify({ input, file_path: body.file_path }), { mode: 0o600 });
        return send_json(response, 200, { workbook, file_path: body.file_path });
      }
      if (method === 'POST' && url.pathname === '/local/refresh_workbook') {
        if (local.status().busy) throw new ApiError(409, 'busy', 'Wait for the current run to finish.');
        const workspace = read_workspace();
        if (!workspace) throw new ApiError(404, 'not_found', 'Choose a workbook first.');
        const workbook = workbooks.upload_source(workspace.file_path);
        workspace.input.workbook_id = workbook.id;
        writeFileSync(workspace_path, JSON.stringify(workspace), { mode: 0o600 });
        return send_json(response, 200, { ...workspace, workbook });
      }
      if (method === 'POST' && url.pathname === '/local/prepare_close') return send_json(response, 200, local.prepare_close());
      if (method === 'GET' && url.pathname === '/local/session') return send_json(response, 200, local.status());
      const run_control = /^\/local\/runs\/([0-9a-f-]{36})\/(stop|abort)$/.exec(url.pathname);
      if (method === 'POST' && run_control) {
        if (run_control[2] === 'abort') return send_json(response, 202, local.request_abort());
        const body = await read_json(request) as { after_step?: unknown };
        if (!Number.isInteger(body.after_step) || Number(body.after_step) < 1 || Number(body.after_step) > 15) throw new ApiError(400, 'invalid_step', 'Choose a valid process step.');
        return send_json(response, 202, local.request_stop(run_control[1], Number(body.after_step)));
      }
      if (method === 'POST' && url.pathname === '/local/jde_environments') {
        const body = await read_json(request) as { urls?: unknown; environment?: unknown };
        return send_json(response, 200, local.set_jde_urls(body.urls, body.environment));
      }
      if (method === 'POST' && url.pathname === '/local/jde_environment') {
        const body = await read_json(request) as { environment?: unknown };
        return send_json(response, 200, local.set_jde_environment(body.environment));
      }
      if (method === 'POST' && url.pathname === '/local/jde_url') {
        const body = await read_json(request) as { url?: unknown };
        if (typeof body.url !== 'string') throw new ApiError(400, 'invalid_jde_url', 'Enter a valid JDE URL.');
        const status = local.status();
        return send_json(response, 200, local.set_jde_urls({ ...status.jde_urls, [status.jde_environment]: body.url }));
      }
      const diagnostics = /^\/local\/runs\/([0-9a-f-]{36})\/diagnostics$/.exec(url.pathname);
      if (method === 'GET' && diagnostics) {
        const job = local.get_job(diagnostics[1]);
        if (!job) throw new ApiError(404, 'not_found', 'Run not found.');
        return send_json(response, 200, { directory: join(directory, 'live', job.id), files: ['trace.zip', 'execution_summary.json'] });
      }
      const diagnostics_zip = /^\/local\/runs\/([0-9a-f-]{36})\/diagnostics\.zip$/.exec(url.pathname);
      if (method === 'GET' && diagnostics_zip) {
        const job = local.get_job(diagnostics_zip[1]);
        if (!job) throw new ApiError(404, 'not_found', 'Run not found.');
        if (['running', 'queued'].includes(job.status)) throw new ApiError(409, 'run_active', 'Wait for the run to finish before downloading diagnostics.');
        const archive = create_diagnostics_zip(job, store.events(job.id, 0) as Array<{ created_at: unknown; message: unknown }>, join(directory, 'live', job.id), options.build_identity);
        response.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="otc-run-${job.id}.zip"` });
        return response.end(archive);
      }
      if (method === 'POST' && url.pathname === '/local/verification') return send_json(response, 202, local.start_verification());
      if (method === 'POST' && url.pathname === '/local/vpn_check') return send_json(response, 200, await local.check_vpn_connection());
      if (method === 'GET' && url.pathname === '/local/saved_credentials') return send_json(response, 200, await local.saved_status());
      if (method === 'POST' && url.pathname === '/local/login_saved') return send_json(response, 200, await local.login_saved());
      if (method === 'POST' && url.pathname === '/local/login') return send_json(response, 200, await local.login(await read_json(request)));
      if (method === 'POST' && url.pathname === '/local/logout') {
        const result = await local.logout();
        return send_json(response, 200, result);
      }
      const request_route = /^\/local\/requests\/([a-zA-Z0-9_-]{8,128})$/.exec(url.pathname);
      if (method === 'GET' && request_route) {
        const previous = store.find_request(request_route[1]);
        if (!previous || previous.job.mode !== 'live') throw new ApiError(404, 'not_found', 'Run request not found.');
        return send_json(response, 200, { job: previous.job });
      }
      if (method === 'POST' && url.pathname === '/local/runs') {
        const key = request.headers['idempotency-key'];
        if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(key)) throw new ApiError(400, 'invalid_request', 'A valid Idempotency-Key is required.');
        const body = await read_json(request, 128 * 1024) as Record<string, unknown>;
        if (!body || body.confirm_live !== true || typeof body.workbook_id !== 'string') throw new ApiError(400, 'confirmation_required', 'Confirm live JDE execution and select a workbook.');
        const { confirm_live, ...fields } = body;
        const workspace = read_workspace();
        if (!store.find_request(key) && workspace?.input.workbook_id === body.workbook_id) workbooks.check_source(body.workbook_id, workspace.file_path);
        const created = local.create(job_input(fields, body.workbook_id), key);
        return send_json(response, created.replayed ? 200 : 202, created);
      }
    }
    if (method === 'GET' && url.pathname === '/workbooks/template') {
      response.writeHead(200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="sales_order_entry_sample.xlsx"',
      });
      return response.end(sample_workbook());
    }
    if (method === 'POST' && url.pathname === '/workbooks') {
      if (request.headers['content-type']?.split(';')[0].trim() !== 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
        throw new ApiError(415, 'unsupported_media_type', 'Send the raw .xlsx file with its Excel content type.');
      }
      let name = request.headers['x-workbook-name'];
      if (typeof name !== 'string') throw new ApiError(400, 'invalid_request', 'X-Workbook-Name is required.');
      if (request.headers['x-workbook-name-encoding'] === 'uri') {
        try { name = decodeURIComponent(name); }
        catch { throw new ApiError(400, 'invalid_request', 'Invalid encoded workbook filename.'); }
      }
      const workbook = workbooks.upload(await read_body(request, 5 * 1024 * 1024), name);
      return send_json(response, 201, { workbook });
    }
    const workbook_route = /^\/workbooks\/([0-9a-f-]{36})(\/preview|\/sheets|\/edit)?$/.exec(url.pathname);
    if (workbook_route) {
      const workbook = store.get_workbook(workbook_route[1]);
      if (!workbook) throw new ApiError(404, 'not_found', 'Workbook not found.');
      if (method === 'GET' && !workbook_route[2]) return send_json(response, 200, { workbook });
      if (method === 'GET' && workbook_route[2] === '/sheets') return send_json(response, 200, workbooks.sheets(workbook.id));
      if (method === 'POST' && workbook_route[2] === '/edit') {
        if (local?.status().busy) throw new ApiError(409, 'busy', 'Wait for the current operation to finish before editing.');
        return send_json(response, 201, { workbook: workbooks.edit(workbook.id, await read_json(request, 512 * 1024)) });
      }
      if (method === 'POST' && workbook_route[2]) {
        const input = job_input(await read_json(request), workbook.id);
        return send_json(response, 200, { mode: 'simulation', input, cases: workbooks.preview(input) });
      }
    }
    if (url.pathname === '/jobs') {
      if (method === 'GET') return send_json(response, 200, { jobs: store.list_jobs() });
      if (method === 'POST') {
        const key = request.headers['idempotency-key'];
        if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(key)) {
          throw new ApiError(400, 'invalid_request', 'Idempotency-Key must contain 8–128 letters, digits, underscores or hyphens.');
        }
        const body = await read_json(request);
        const workbook_id = (body as { workbook_id?: unknown } | null)?.workbook_id;
        if (typeof workbook_id !== 'string') throw new ApiError(400, 'invalid_request', 'workbook_id is required.');
        const input = job_input(body, workbook_id);
        try {
          const created = jobs.create(input, workbooks.preview(input), key);
          response.setHeader('Location', `/jobs/${created.job.id}`);
          return send_json(response, created.replayed ? 200 : 202, created);
        } catch (error) {
          if (error instanceof Error && error.message === 'IDEMPOTENCY_CONFLICT') {
            throw new ApiError(409, 'idempotency_conflict', 'This request key already belongs to different inputs.');
          }
          throw error;
        }
      }
    }
    const job_route = /^\/jobs\/([0-9a-f-]{36})(?:\/(events|result|cancel))?$/.exec(url.pathname);
    if (job_route) {
      const job = store.get_job(job_route[1]);
      if (!job) throw new ApiError(404, 'not_found', 'Job not found.');
      if (method === 'GET' && !job_route[2]) return send_json(response, 200, { job });
      if (method === 'GET' && job_route[2] === 'events') {
        const cursor = url.searchParams.get('after') || '0';
        if (!/^\d{1,15}$/.test(cursor)) throw new ApiError(400, 'invalid_request', 'after must be a nonnegative integer.');
        const events = store.events(job.id, Number(cursor));
        return send_json(response, 200, { events, next_cursor: events.length ? events[events.length - 1].sequence : Number(cursor) });
      }
      if (method === 'GET' && job_route[2] === 'result') {
        if (job.status !== 'completed') throw new ApiError(409, 'result_not_ready', `Job is ${job.status}; no completed result exists.`);
        return send_json(response, 200, { job_id: job.id, result: job.result });
      }
      if (method === 'POST' && job_route[2] === 'cancel') {
        const body = await read_json(request);
        if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length) {
          throw new ApiError(400, 'invalid_request', 'Cancellation body must be an empty object.');
        }
        if (job.mode === 'live') throw new ApiError(409, 'live_cancel_not_supported', 'Live submissions cannot be safely cancelled. Keep the application open until the run stops.');
        return send_json(response, 200, { job: jobs.cancel(job) });
      }
    }
    throw new ApiError(404, 'not_found', 'Endpoint not found.');
  }

  return {
    server,
    start_queue: () => jobs.start(),
    async close() {
      if (closing) return;
      closing = true;
      try {
        if (server.listening) await new Promise<void>((resolve_close, reject) => {
          server.close(error => error ? reject(error) : resolve_close());
          server.closeIdleConnections();
        });
        await local?.close();
        await jobs.close();
      } finally { store.close(); release_lock(); }
    },
  };
}
