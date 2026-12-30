// File role: Implements a local desktop backend responsibility in local_execution.ts.

import { validate_runtime_inputs } from '../../src/workflows/otc/48/run_selection';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { dirname, resolve, join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync, renameSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { ApiStore, type JobInput, type JobRecord } from './store';
import type { CredentialVault } from './credential_vault';
import { ApiError, Workbooks } from './workbooks';
import { jde_login_url } from '../../src/config/jde';
import { setTimeout as delay } from 'node:timers/promises';

export interface LocalCredentials { user_id: string; password: string }
export type JdeEnvironment = 'DV' | 'PY' | 'PD';
type JdeEnvironmentUrls = Record<JdeEnvironment, string>;
const jde_environment_names: JdeEnvironment[] = ['DV', 'PY', 'PD'];
export interface LocalRunRequest {
  action: 'login' | 'workflow'; credentials: LocalCredentials;
  output_directory: string; workbook_path?: string; input?: JobInput;
  on_activity?: (message: string) => void;
  on_process?: (process_no: number) => void;
  background?: boolean;
  on_verification?: (message: string) => void;
  on_summary?: (entry: LocalOutcome['summary'][number]) => void;
  control_path?: string;
  on_child?: (child: ChildProcess) => void;
  jde_url?: string;
}
export type LocalConnectionProbe = (target_url: string, on_verification?: (message: string) => void) => Promise<void>;
export interface LocalOutcome { summary: { test_no: string; order_number: string; load_number: string }[] }
export type LocalRunner = (request: LocalRunRequest) => Promise<LocalOutcome | void>;
class LocalRunError extends Error {
  constructor(message: string, readonly summary: LocalOutcome['summary'] = []) { super(message); }
}

/** Launch only root-config login/workflow tags. Secrets go through the child's environment, never argv or files. */
export const run_local_playwright = create_playwright_runner();

/** Check reachability of the active JDE endpoint without requiring credentials or opening the workflow runner. */
export const probe_jde_connection: LocalConnectionProbe = async (target_url, on_verification) => {
  for (let attempt = 0; attempt <= 3; attempt++) {
    on_verification?.(attempt ? `Checking VPN connection — retry ${attempt} of 3…` : 'Checking VPN connection…');
    try {
      const response = await fetch(target_url, { signal: AbortSignal.timeout(10000) });
      await response.body?.cancel();
      if (!response.ok) throw new Error('JDE endpoint unavailable');
      return;
    } catch {
      if (attempt === 3) throw new ApiError(503, 'vpn_unavailable', 'Unable to reach JDE after three connection retries. Connect your VPN, then try again.');
      await delay(1000);
    }
  }
};

function find_runner_root() {
  let directory = resolve(__dirname);
  for (let depth = 0; depth < 5; depth++) {
    if (existsSync(join(directory, 'playwright.config.ts')) && existsSync(join(directory, 'node_modules/playwright/cli.js'))) return directory;
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  throw new Error('Packaged Playwright configuration or runtime is missing. Reinstall the complete desktop application.');
}

/** Tests may override the target; desktop requests use the locally configured active environment. */
export function create_playwright_runner(login_url?: string): LocalRunner {
 return async request => {
  const target_url = login_url || request.jde_url || jde_login_url;
  if (request.action === 'login') {
    // Only this read-only connection probe is retried; authentication is attempted once.
    await probe_jde_connection(target_url, request.on_verification);
    request.on_verification?.('Verifying your JDE credentials securely…');
  }
  const root = find_runner_root();
  if (existsSync(join(root, 'build_manifest.json'))) {
    const identity = require(join(root, 'scripts/build/build_manifest.cjs')).verify_manifest(root);
    request.on_activity?.(`[Build] Version ${identity.version}; commit ${identity.commit}; local changes ${identity.dirty}. Packaged files verified.`);
  }
  const environment = { ...process.env };
  for (const key of Object.keys(environment)) {
    if (/^JDE_|^OTC48_|^PLAYWRIGHT_|^PW_/.test(key)) delete environment[key];
  }
  Object.assign(environment, {
    OTC48_DESKTOP_MODE: '1', JDE_USER_ID: request.credentials.user_id, JDE_PASSWORD: request.credentials.password,
    OTC48_BACKGROUND_LOGIN: request.action === 'login' ? '1' : '0',
    OTC48_ARTIFACT_RUN_ID: randomUUID(), OTC48_DESKTOP_OUTPUT: request.output_directory,
    PLAYWRIGHT_BROWSERS_PATH: join(root, 'browser_runtime'), PLAYWRIGHT_NO_COPY_PROMPT: '1',
    OTC48_RUN_SELECTION: request.input?.steps ? JSON.stringify({ steps: request.input.steps, runtime_inputs: request.input.runtime_inputs }) : '',
    OTC48_EXCEL_FILE: request.workbook_path || '', OTC48_TEST_NOS: request.input?.selection || 'all',
    OTC48_RUN_CONTROL: request.control_path || '',
    OTC48_TEST_DATE: request.input?.date || '', OTC48_TEST_DATE_COLUMN: request.input?.date_column || 'RequestedDate',
  });
  environment.JDE_URL = target_url;
  mkdirSync(request.output_directory, { recursive: true });
  const code = await new Promise<number | null>((resolve_run, reject) => {
    const child = spawn(process.execPath, [join(root, 'node_modules/playwright/cli.js'), 'test',
      '--config', join(root, 'playwright.config.ts'), '--grep', request.action === 'login' ? '@login$' : request.input?.steps ? '@selected_processes$' : '@workflow$',
      '--workers=1', '--retries=0', '--trace=retain-on-failure', '--reporter', join(root, 'scripts/runtime/local_reporter.cjs')], {
      cwd: root, env: environment, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    });
    request.on_child?.(child);
    const lines = createInterface({ input: child.stdout! });
    lines.on('line', line => {
      if (line.length > 16000) return;
      try {
        const event = JSON.parse(line);
        if (Number.isInteger(event.current_process) && event.current_process >= 1 && event.current_process <= 15) request.on_process?.(event.current_process);
        if (typeof event.activity === 'string') request.on_activity?.(event.activity);
        if (event.summary && ['test_no','order_number','load_number'].every(key => typeof event.summary[key] === 'string')) request.on_summary?.(event.summary);
      }
      catch { /* Only the reporter's structured activity protocol is accepted. */ }
    });
    child.once('error', () => reject(new Error('Local browser runner could not start.')));
    child.once('close', resolve_run);
  });
  let report: { success: boolean; summary: LocalOutcome['summary']; errors: string[] };
  try { report = JSON.parse(readFileSync(join(request.output_directory, 'execution_summary.json'), 'utf8')); }
  catch { throw new LocalRunError('Runner outcome is unknown; its completion report is missing. Review JDE before another run.'); }
  if (code !== 0 || !report.success) throw new LocalRunError(report.errors.join('\n') || 'Local JDE operation did not complete. Review JDE before another run.', report.summary);
  return { summary: report.summary };
 };
}


/** One desktop owns credentials in memory and one operation at a time. Live work is never resumed or replayed. */
export class LocalExecution {
  private readonly jde_settings_path: string;
  private jde_environment: JdeEnvironment = 'DV';
  private jde_urls: JdeEnvironmentUrls = { DV: jde_login_url, PY: '', PD: '' };
  private credentials?: LocalCredentials;
  private task?: Promise<LocalOutcome | void>;
  private active_child?: ChildProcess;
  private active_control_path?: string;
  private active_job?: JobRecord;
  private abort_requested = false;
  private closing = false;
  private verification_timer?: ReturnType<typeof setTimeout>;
  private automatic_verification = false;
  private verification_checking = false;
  private verified_at?: number;
  private deferred_verification_at?: number;
  private verification_error = '';
  private verification_error_code = '';
  private verification_message = '';
  private readonly verification_interval_ms = 30 * 60 * 1000;

  get_job(id: string) { return this.store.get_job(id); }

  constructor(private readonly store: ApiStore, private readonly workbooks: Workbooks,
    private readonly directory: string, private readonly runner: LocalRunner, private readonly vault?: CredentialVault,
    private readonly now: () => number = Date.now, private readonly connection_probe: LocalConnectionProbe = probe_jde_connection) {
    this.jde_settings_path = join(directory, 'jde_environments.json');
    this.load_jde_environments();
    for (const job of store.pending_jobs().filter(entry => entry.mode === 'live')) {
      job.status = 'interrupted';
      store.update_job(job, 'Desktop stopped during a live run. Business outcome requires review; this run will not be replayed.');
    }
  }

  request_stop(job_id: string, after_step: number) {
    if (!this.active_child || !this.active_control_path) throw new ApiError(409, 'not_running', 'No workflow is currently running.');
    const job = this.active_job;
    if (!job || job.id !== job_id || job.status !== 'running') throw new ApiError(409, 'not_running', 'This run is no longer running.');
    if (!Number.isInteger(after_step) || after_step < 1 || after_step > 15 || (job.input.steps && !job.input.steps.includes(after_step))) throw new ApiError(400, 'invalid_stop', 'Select a process included in this run.');
    if (after_step <= (job.current_process || 0)) throw new ApiError(409, 'process_started', 'That process has already started. Select a future process.');
    // Rename a complete document so the worker never reads a partially written request.
    const temporary_path = this.active_control_path + '.tmp';
    mkdirSync(join(this.directory, 'live'), { recursive: true });
    writeFileSync(temporary_path, JSON.stringify({ job_id, after_step }), { mode: 0o600 });
    renameSync(temporary_path, this.active_control_path);
    job.stop_after_step = after_step;
    this.store.update_job(job, `Stop requested after process ${after_step}.`);
    return { requested: true, after_step };
  }

  request_abort() {
    if (!this.active_child) throw new ApiError(409, 'not_running', 'No workflow is currently running.');
    this.abort_requested = true;
    this.active_child.kill();
    return { requested: true };
  }

  /** Expose the verified account name for the local profile, never passwords or browser session state. */
  status() { return { authenticated: !!this.credentials, user_id: this.credentials?.user_id || '', busy: !!this.task,
    jde_url: this.jde_urls[this.jde_environment], jde_environment: this.jde_environment, jde_urls: { ...this.jde_urls },
    verification: { checking: this.verification_checking, verified_at: this.verified_at ?? null,
      next_check_at: this.automatic_verification && this.verified_at !== undefined ? this.verified_at + this.verification_interval_ms : null,
      interval_minutes: 30, error: this.verification_error, error_code: this.verification_error_code, message: this.verification_message } }; }

  /** Enable idle checks once per app session. Repeated calls never create overlapping or early logins. */
  start_verification() {
    if (!this.closing) { this.automatic_verification = true; void this.verify_if_due(); }
    return this.status();
  }

  /** Probe the selected JDE endpoint before showing the desktop sign-in page; this never authenticates or changes saved credentials. */
  async check_vpn_connection() {
    if (this.task || this.closing) throw new ApiError(409, 'busy', 'Wait for the current operation to finish.');
    this.verification_checking = true;
    this.verification_message = 'Checking VPN connection…';
    this.verification_error = '';
    this.verification_error_code = '';
    this.task = Promise.resolve().then(() => this.connection_probe(this.jde_urls[this.jde_environment], message => { this.verification_message = message; }));
    try {
      await this.task;
      this.verification_message = 'VPN connection verified.';
      return { connected: true };
    } catch (error) {
      this.verification_error = error instanceof Error ? error.message : 'Unable to reach JDE. Connect your VPN, then try again.';
      this.verification_error_code = error instanceof ApiError ? error.code : 'vpn_unavailable';
      throw error instanceof ApiError ? error : new ApiError(503, 'vpn_unavailable', this.verification_error);
    } finally {
      this.task = undefined;
      this.verification_checking = false;
    }
  }

  /** Save the three locally selected JDE URLs without changing the active environment. */
  set_jde_urls(value: unknown, selected_environment?: unknown) {
    if (this.task || this.closing) throw new ApiError(409, 'busy', 'Wait for the current operation to finish.');
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError(400, 'invalid_jde_urls', 'Provide URLs for DV, PY and PD.');
    const fields = value as Record<string, unknown>;
    if (Object.keys(fields).some(key => !jde_environment_names.includes(key as JdeEnvironment))) {
      throw new ApiError(400, 'invalid_jde_urls', 'Only DV, PY and PD URLs are supported.');
    }
    const next_urls = {
      DV: this.validate_jde_url(fields.DV, true),
      PY: this.validate_jde_url(fields.PY, true),
      PD: this.validate_jde_url(fields.PD, true),
    };
    let next_environment = this.jde_environment;
    if (selected_environment !== undefined) {
      if (typeof selected_environment !== 'string' || !jde_environment_names.includes(selected_environment as JdeEnvironment)) {
        throw new ApiError(400, 'invalid_jde_environment', 'Choose DV, PY or PD.');
      }
      next_environment = selected_environment as JdeEnvironment;
    }
    if (!next_urls[next_environment]) {
      throw new ApiError(400, 'invalid_jde_url', `Set the ${next_environment} URL before making it active.`);
    }
    const active_target_changed = next_environment !== this.jde_environment ||
      this.jde_urls[next_environment] !== next_urls[next_environment];
    this.persist_jde_environments(next_environment, next_urls);
    this.jde_environment = next_environment;
    this.jde_urls = next_urls;
    if (active_target_changed) this.reverify_active_target();
    return this.status();
  }

  /** Select a configured environment and re-check the sign-in against its JDE URL. */
  set_jde_environment(value: unknown) {
    return this.set_jde_urls(this.jde_urls, value);
  }

  private validate_jde_url(value: unknown, allow_empty: boolean): string {
    if (typeof value !== 'string') throw new ApiError(400, 'invalid_jde_url', 'Enter a valid HTTP or HTTPS JDE URL.');
    const normalized = value.trim();
    if (!normalized && allow_empty) return '';
    let url: URL;
    try { url = new URL(normalized); } catch { throw new ApiError(400, 'invalid_jde_url', 'Enter a valid HTTP or HTTPS JDE URL.'); }
    if (!['http:', 'https:'].includes(url.protocol)) throw new ApiError(400, 'invalid_jde_url', 'JDE URL must use HTTP or HTTPS.');
    return normalized;
  }

  private load_jde_environments() {
    let stored: { environment?: unknown; urls?: unknown };
    try { stored = JSON.parse(readFileSync(this.jde_settings_path, 'utf8')); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    if (!stored || typeof stored !== 'object' || !stored.urls || typeof stored.urls !== 'object' || Array.isArray(stored.urls) ||
      typeof stored.environment !== 'string' || !jde_environment_names.includes(stored.environment as JdeEnvironment)) {
      throw new Error('Stored JDE environment settings are invalid. Review jde_environments.json before restarting.');
    }
    const urls = stored.urls as Record<string, unknown>;
    this.jde_urls = {
      DV: this.validate_jde_url(urls.DV, true),
      PY: this.validate_jde_url(urls.PY, true),
      PD: this.validate_jde_url(urls.PD, true),
    };
    this.jde_environment = stored.environment as JdeEnvironment;
    if (!this.jde_urls[this.jde_environment]) throw new Error('The active JDE environment has no URL. Review jde_environments.json before restarting.');
  }

  private persist_jde_environments(environment: JdeEnvironment, urls: JdeEnvironmentUrls) {
    const temporary_path = this.jde_settings_path + '.tmp';
    writeFileSync(temporary_path, JSON.stringify({ environment, urls }), { mode: 0o600 });
    renameSync(temporary_path, this.jde_settings_path);
  }

  private reverify_active_target() {
    this.verified_at = undefined;
    this.verification_error = '';
    this.verification_error_code = '';
    if (this.credentials || this.automatic_verification) {
      this.automatic_verification = true;
      void this.verify_if_due();
    }
  }

  private schedule_verification(delay_ms?: number) {
    clearTimeout(this.verification_timer);
    if (!this.automatic_verification || this.closing) return;
    const remaining = this.verified_at === undefined ? 0 : this.verified_at + this.verification_interval_ms - this.now();
    let delay = delay_ms ?? Math.max(0, remaining);
    if (delay_ms !== undefined) this.deferred_verification_at = this.now() + delay_ms;
    else if (this.deferred_verification_at !== undefined && this.deferred_verification_at > this.now()) {
      delay = this.deferred_verification_at - this.now();
    }
    this.verification_timer = setTimeout(() => { void this.verify_if_due(true); }, delay);
    this.verification_timer.unref();
  }

  /** A background login owns the operation lock, never overlaps a workflow and never retries a failed check automatically. */
  async verify_if_due(automatic = false) {
    if (!this.automatic_verification || this.closing) return;
    if (automatic && this.deferred_verification_at !== undefined && this.deferred_verification_at > this.now()) {
      this.schedule_verification(); return;
    }
    if (this.task) { this.schedule_verification(60_000); return; }
    if (!automatic) this.deferred_verification_at = undefined;
    if (this.credentials && this.verified_at !== undefined && this.now() < this.verified_at + this.verification_interval_ms) {
      this.schedule_verification(); return;
    }
    clearTimeout(this.verification_timer);
    this.verification_checking = true;
    this.verification_message = 'Checking VPN connection…';
    this.verification_error = '';
    this.verification_error_code = '';
    // Reserve the lock before reading the encrypted vault, so Run cannot race that asynchronous read.
    this.task = Promise.resolve().then(async () => {
      const credentials = this.credentials || await this.vault?.load();
      if (!credentials) { this.automatic_verification = false; return; }
      await this.runner({ action: 'login', background: true, credentials, jde_url: this.jde_urls[this.jde_environment], on_verification: message => { this.verification_message = message; }, output_directory: join(this.directory, 'live', randomUUID()) });
      this.credentials = credentials;
      this.verified_at = this.now();
      this.verification_error = '';
      this.verification_error_code = '';
    });
    try { await this.task; }
    catch (error) {
      this.credentials = undefined;
      this.verification_error = error instanceof ApiError ? error.message : 'JDE credential verification did not complete. Check your user ID and password, then verify again.';
      this.verification_error_code = error instanceof ApiError ? error.code : 'verification_failed';
      this.automatic_verification = false;
    } finally {
      this.task = undefined;
      this.verification_checking = false;
      this.schedule_verification();
    }
  }

  /** Verify login using the existing JDE session helper; keep credentials only after a successful check. */
  async login(value: unknown) {
    if (this.task || this.closing) throw new ApiError(409, 'busy', 'Wait for the current operation to finish.');
    this.automatic_verification = false;
    clearTimeout(this.verification_timer);
    this.credentials = undefined;
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError(400, 'invalid_credentials', 'Enter JDE credentials.');
    const fields = value as Record<string, unknown>;
    if (Object.keys(fields).some(key => !['user_id', 'password', 'remember'].includes(key)) ||
      typeof fields.user_id !== 'string' || !fields.user_id.trim() || fields.user_id.length > 128 ||
      typeof fields.password !== 'string' || !fields.password || fields.password.length > 512 ||
      fields.user_id.includes('\0') || fields.password.includes('\0')) {
      throw new ApiError(400, 'invalid_credentials', 'Enter a valid JDE user ID and password.');
    }
    if (fields.remember !== undefined && typeof fields.remember !== 'boolean') throw new ApiError(400, 'invalid_request', 'Remember must be a boolean.');
    const credentials = { user_id: fields.user_id.trim(), password: fields.password };
    this.verification_checking = true;
    this.verification_message = 'Checking VPN connection…';
    this.verification_error = '';
    this.verification_error_code = '';
    this.task = Promise.resolve().then(() => this.runner({ action: 'login', background: true, credentials, jde_url: this.jde_urls[this.jde_environment], on_verification: message => { this.verification_message = message; }, output_directory: join(this.directory, 'live', randomUUID()) }));
    try {
      await this.task;
      if (fields.remember === true) {
        if (!this.vault) throw new ApiError(503, 'credential_storage_unavailable', 'Secure credential storage is unavailable. Leave Remember unchecked to sign in for this session.');
        try { await this.vault.save(credentials); }
        catch { throw new ApiError(503, 'credential_storage_unavailable', 'JDE sign-in succeeded, but Windows could not save credentials securely. Leave Remember unchecked to retry for this session.'); }
      } else await this.vault?.clear();
      this.credentials = credentials;
      this.verified_at = this.now();
      this.verification_error = '';
      this.verification_error_code = '';
      this.automatic_verification = true;
    }
    catch (error) {
      this.automatic_verification = false;
      this.verification_error = error instanceof ApiError ? error.message : 'JDE sign-in did not complete. Check your credentials and try again.';
      this.verification_error_code = error instanceof ApiError ? error.code : 'login_failed';
      if (error instanceof ApiError) throw error;
      throw new ApiError(422, 'login_failed', 'JDE sign-in did not complete. Check VPN, credentials and browser availability.');
    }
    finally { this.task = undefined; this.verification_checking = false; this.schedule_verification(); }
    return this.status();
  }

  /** Report only whether a saved sign-in exists; never return its password to the screen. */
  async saved_status() {
    try { const saved = await this.vault?.load(); return { available: !!saved, user_id: saved?.user_id || '', storage_available: !!this.vault }; }
    catch { return { available: false, user_id: '', storage_available: !!this.vault, error: 'Saved credentials could not be read. Enter and verify replacements.' }; }
  }

  /** Explicitly retry stored credentials after a failed background check or credential change. */
  async login_saved() {
    if (this.task || this.closing) throw new ApiError(409, 'busy', 'Wait for the current operation to finish.');
    this.automatic_verification = false;
    clearTimeout(this.verification_timer);
    this.credentials = undefined;
    let saved: LocalCredentials | undefined;
    this.task = Promise.resolve().then(async () => { saved = await this.vault?.load(); });
    try { await this.task; }
    catch { throw new ApiError(422, 'saved_login_unavailable', 'Saved credentials could not be read. Enter new credentials.'); }
    finally { this.task = undefined; }
    if (!saved) throw new ApiError(404, 'no_saved_credentials', 'No saved credentials are available.');
    return this.login({ ...saved, remember: true });
  }

  /** Refuse sign-out while a running operation still owns these credentials. */
  async logout() {
    if (this.task) throw new ApiError(409, 'busy', 'Wait for the current operation to finish.');
    // Switching accounts must not silently restore the previous user's saved
    // credentials when the desktop application starts again.
    this.task = Promise.resolve().then(() => this.vault?.clear());
    try { await this.task; }
    catch { throw new ApiError(503, 'credential_storage_unavailable', 'Could not remove saved credentials. Try logging out again before switching accounts.'); }
    finally { this.task = undefined; }
    this.credentials = undefined;
    this.automatic_verification = false;
    this.verification_error = '';
    this.verification_error_code = '';
    clearTimeout(this.verification_timer);
    return this.status();
  }

  /** A durable request key prevents duplicate submissions after a lost HTTP response. */
  create(input: JobInput, key: string) {
    const fingerprint = createHash('sha256').update(JSON.stringify({ mode: 'live', input })).digest('hex');
    const previous = this.store.find_request(key);
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw new ApiError(409, 'idempotency_conflict', 'Request key belongs to different inputs.');
      return { job: previous.job, replayed: true };
    }
    if (this.task || this.closing) throw new ApiError(409, 'busy', 'A local operation is already running.');
    if (!this.credentials) throw new ApiError(401, 'jde_login_required', 'Sign in to JDE first.');
    const cases = this.workbooks.preview(input);
    try { validate_runtime_inputs(input, cases.map(entry => entry.test_no)); }
    catch (error) { throw new ApiError(400, 'invalid_request', (error as Error).message); }
    const workbook_path = this.workbooks.live_file_path(input);
    const now = new Date().toISOString();
    const job: JobRecord = { id: randomUUID(), mode: 'live', status: 'running', input, cases,
      created_at: now, updated_at: now, completed_steps: 0, total_steps: 1, result: null };
    this.store.add_job(job, key, fingerprint);
    this.store.update_job(job, 'Local JDE workflow started. Keep VPN connected and this application open.');
    const credentials = this.credentials;
    let activity_count = 0;
    this.active_control_path = join(this.directory, 'live', `${job.id}.control`);
    this.active_job = job;
    this.task = Promise.resolve().then(() => this.runner({ action: 'workflow', credentials, input, workbook_path, control_path: this.active_control_path, jde_url: this.jde_urls[this.jde_environment],
      on_child: child => { this.active_child = child; },
      on_process: process_no => { job.current_process = Math.max(job.current_process || 0, process_no); this.store.update_job(job, `Process ${process_no} started.`); },
      on_summary: entry => {
        job.summary = [...(job.summary || []).filter(row => row.test_no !== entry.test_no), entry];
        this.store.update_job(job, 'Generated order/load results updated.');
      },
      on_activity: message => {
        if (activity_count++ >= 10000) return;
        let safe = String(message).slice(0, 2000);
        for (const secret of [credentials.password, credentials.user_id].filter(Boolean).sort((a, b) => b.length - a.length)) safe = safe.split(secret).join('[redacted]');
        this.store.add_event(job.id, safe);
      },
      output_directory: join(this.directory, 'live', job.id) })).then(outcome => {
      job.status = 'completed'; job.completed_steps = 1;
      job.summary = outcome?.summary;
      job.result = { simulated: false, completed_cases: cases.length, report_completion_verified: false };
      this.store.update_job(job, 'Workflow finished with submission acknowledgements. Asynchronous report completion is not verified.');
    }, error => {
      // Keep progress summaries already received from the reporter when a stop/abort
      // interrupts the runner before it can write its final execution summary.
      if (error instanceof LocalRunError) {
        if (error.summary.length) job.summary = [...(job.summary || []).filter(row => !error.summary.some(entry => entry.test_no === row.test_no)), ...error.summary];
        job.detail = error.message;
      }
      const stopped = error instanceof LocalRunError && /OTC_STOPPED_AFTER_PROCESS:\d+/.test(error.message);
      job.status = this.abort_requested ? 'aborted' : stopped ? 'stopped' : 'failed';
      if (stopped) job.detail = 'Stopped at your selected process. No later process was submitted. Review the captured results before starting a new run.';
      // A business failure does not establish that credentials are invalid. Keep the interval policy.
      this.store.update_job(job, 'Workflow stopped. Some actions may have been submitted; review JDE before another run. No action was automatically replayed.');
    }).finally(() => { this.task = undefined; this.active_child = undefined; this.active_job = undefined; this.abort_requested = false; if (this.active_control_path) { try { unlinkSync(this.active_control_path); } catch {} this.active_control_path = undefined; } this.schedule_verification(); });
    return { job, replayed: false };
  }

  /** Atomically reserve idle shutdown and reject future login/run requests. */
  prepare_close() {
    if (this.task) throw new ApiError(409, 'busy', 'A JDE operation is running. Keep the application open until it finishes.');
    this.closing = true;
    clearTimeout(this.verification_timer);
    this.credentials = undefined;
    return { ready: true };
  }

  /** Shutdown waits for live work rather than killing an uncertain business submission. */
  async close() { this.closing = true; clearTimeout(this.verification_timer); try { await this.task; } finally { this.credentials = undefined; } }
}
