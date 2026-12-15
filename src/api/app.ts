import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { timingSafeEqual, randomBytes } from 'node:crypto';
import { mkdirSync, openSync, closeSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ApiStore } from './store';
import { SimulatedJobs } from './jobs';
import { ApiError, Workbooks, job_input, sample_workbook } from './workbooks';
import { workbook_html, workbook_css, workbook_js } from './workbook_screen';

export interface ApiOptions {
  data_directory: string;
  token: string;
  step_delay_ms?: number;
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

async function read_json(request: IncomingMessage): Promise<unknown> {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new ApiError(415, 'unsupported_media_type', 'Use application/json.');
  }
  const body = await read_body(request, 16 * 1024);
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
  const jobs = new SimulatedJobs(store, options.step_delay_ms);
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
    if (method === 'GET' && ['/', '/ui/workbook.css', '/ui/workbook.js'].includes(url.pathname)) {
      if (url.pathname === '/') response.setHeader('Set-Cookie', `otc_ui_session=${ui_session}; HttpOnly; SameSite=Strict; Path=/`);
      const asset = url.pathname === '/' ? workbook_html : url.pathname.endsWith('.css') ? workbook_css : workbook_js;
      const type = url.pathname === '/' ? 'text/html' : url.pathname.endsWith('.css') ? 'text/css' : 'text/javascript';
      response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
      return response.end(asset);
    }
    if (method === 'GET' && url.pathname === '/health') {
      return send_json(response, 200, { status: 'ok', mode: 'simulation', live_execution: false });
    }
    const supplied_token = Buffer.from(request.headers.authorization || '');
    const cookie = request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith('otc_ui_session='))?.slice('otc_ui_session='.length) || '';
    const has_ui_session = matches_secret(cookie, ui_session);
    if (!has_ui_session && (supplied_token.length !== expected_token.length || !timingSafeEqual(supplied_token, expected_token))) {
      throw new ApiError(401, 'unauthorized', 'A valid local API bearer token is required.');
    }
    if (closing) throw new ApiError(503, 'shutting_down', 'Service is shutting down.');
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
    const workbook_route = /^\/workbooks\/([0-9a-f-]{36})(\/preview)?$/.exec(url.pathname);
    if (workbook_route) {
      const workbook = store.get_workbook(workbook_route[1]);
      if (!workbook) throw new ApiError(404, 'not_found', 'Workbook not found.');
      if (method === 'GET' && !workbook_route[2]) return send_json(response, 200, { workbook });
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
        await jobs.close();
      } finally { store.close(); release_lock(); }
    },
  };
}
