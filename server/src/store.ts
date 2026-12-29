// File role: Implements a local desktop backend responsibility in store.ts.

import type { RunSelection } from '../../src/workflows/otc/48/run_selection';
import { DatabaseSync } from 'node:sqlite';

export interface WorkbookRecord {
  id: string;
  file_name: string;
  sha256: string;
  created_at: string;
  case_count: number;
}

export interface CasePreview { test_no: string; line_count: number }
export interface JobInput extends RunSelection {
  workbook_id: string;
  selection: string;
  date: string;
  date_column: string;
}
export type JobStatus = 'queued' | 'running' | 'completed' | 'cancelled' | 'interrupted' | 'failed' | 'stopped' | 'aborted';
export interface JobRecord {
  id: string;
  mode: 'simulation' | 'live';
  status: JobStatus;
  created_at: string;
  updated_at: string;
  input: JobInput;
  cases: CasePreview[];
  summary?: { test_no: string; order_number: string; load_number: string }[];
  detail?: string;
  current_process?: number;
  stop_after_step?: number;
  completed_steps: number;
  total_steps: number;
  result: { simulated: true; business_transactions: 0; completed_cases: number } | { simulated: false; completed_cases: number; report_completion_verified: false } | null;
}

/** One local service process owns this database; concurrent service instances are unsupported. */
export class ApiStore {
  private readonly database: DatabaseSync;

  constructor(file_path: string) {
    this.database = new DatabaseSync(file_path);
    this.database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS workbooks (id TEXT PRIMARY KEY, record TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY, idempotency_key TEXT NOT NULL UNIQUE,
        fingerprint TEXT NOT NULL, record TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS events (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT, job_id TEXT NOT NULL REFERENCES jobs(id),
        created_at TEXT NOT NULL, message TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS job_events ON events(job_id, sequence);
    `);
  }

  /** Persist only validated workbook metadata; its immutable file is owned by the service. */
  add_workbook(record: WorkbookRecord) {
    this.database.prepare('INSERT INTO workbooks VALUES (?, ?)').run(record.id, JSON.stringify(record));
  }

  get_workbook(id: string): WorkbookRecord | undefined {
    const row = this.database.prepare('SELECT record FROM workbooks WHERE id = ?').get(id);
    return row ? JSON.parse(String(row.record)) : undefined;
  }

  find_request(key: string): { fingerprint: string; job: JobRecord } | undefined {
    const row = this.database.prepare('SELECT fingerprint, record FROM jobs WHERE idempotency_key = ?').get(key);
    return row ? { fingerprint: String(row.fingerprint), job: JSON.parse(String(row.record)) } : undefined;
  }

  /** Insert the job and its first event atomically, before acknowledging a submission. */
  add_job(job: JobRecord, key: string, fingerprint: string) {
    this.transaction(() => {
      this.database.prepare('INSERT INTO jobs VALUES (?, ?, ?, ?)').run(job.id, key, fingerprint, JSON.stringify(job));
      this.add_event(job.id, job.mode === 'live' ? 'Live local run registered; never automatically replay.' : 'Simulated job queued; no JDE actions will be performed.');
    });
  }

  get_job(id: string): JobRecord | undefined {
    const row = this.database.prepare('SELECT record FROM jobs WHERE id = ?').get(id);
    return row ? JSON.parse(String(row.record)) : undefined;
  }

  list_jobs(): JobRecord[] {
    return this.database.prepare('SELECT record FROM jobs ORDER BY rowid DESC LIMIT 100').all()
      .map(row => JSON.parse(String(row.record)));
  }

  pending_jobs(): JobRecord[] {
    return this.database.prepare("SELECT record FROM jobs WHERE json_extract(record, '$.status') IN ('queued', 'running') ORDER BY rowid").all()
      .map(row => JSON.parse(String(row.record)));
  }

  /** Store progress and its event together so polling cannot observe mismatched state. */
  update_job(job: JobRecord, message: string) {
    job.updated_at = new Date().toISOString();
    this.transaction(() => {
      this.database.prepare('UPDATE jobs SET record = ? WHERE id = ?').run(JSON.stringify(job), job.id);
      this.add_event(job.id, message);
    });
  }

  events(id: string, after: number) {
    return this.database.prepare('SELECT sequence, created_at, message FROM events WHERE job_id = ? AND sequence > ? ORDER BY sequence LIMIT 200').all(id, after);
  }

  close() { this.database.close(); }

  /** Append local activity without changing the business outcome or replaying an action. */
  add_event(id: string, message: string) {
    this.database.prepare('INSERT INTO events(job_id, created_at, message) VALUES (?, ?, ?)').run(id, new Date().toISOString(), message);
  }

  private transaction(action: () => void) {
    this.database.exec('BEGIN IMMEDIATE');
    try { action(); this.database.exec('COMMIT'); }
    catch (error) { this.database.exec('ROLLBACK'); throw error; }
  }
}
