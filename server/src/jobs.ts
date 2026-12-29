// File role: Implements a local desktop backend responsibility in jobs.ts.

import { randomUUID, createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { simulated_stages } from '../../src/workflows/otc/48/simulated_job';
import { ApiStore, type CasePreview, type JobInput, type JobRecord } from './store';

/** Serial simulation queue. Only queued jobs resume; interrupted running jobs are never replayed. */
export class SimulatedJobs {
  private stopping = false;
  private task?: Promise<void>;
  private readonly abort = new AbortController();

  constructor(private readonly store: ApiStore, private readonly step_delay_ms = 100) {
    for (const job of store.pending_jobs().filter(entry => entry.mode === 'simulation')) {
      if (job.status === 'running') {
        job.status = 'interrupted';
        store.update_job(job, 'Service restarted during simulation; job was not replayed.');
      }
    }
  }

  /** Return the previous job on a matching request key; reject reuse for different inputs. */
  create(input: JobInput, cases: CasePreview[], key: string): { job: JobRecord; replayed: boolean } {
    const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const previous = this.store.find_request(key);
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw new Error('IDEMPOTENCY_CONFLICT');
      return { job: previous.job, replayed: true };
    }
    const now = new Date().toISOString();
    const job: JobRecord = {
      id: randomUUID(), mode: 'simulation', status: 'queued', created_at: now, updated_at: now,
      input, cases, completed_steps: 0, total_steps: cases.length * (input.steps ? input.steps.length + 1 : simulated_stages.length), result: null,
    };
    this.store.add_job(job, key, fingerprint);
    this.start();
    return { job, replayed: false };
  }

  start() {
    if (!this.stopping && !this.task) {
      this.task = this.run().finally(() => { this.task = undefined; });
    }
  }

  /** Cancellation is durable and checked before the next simulated stage. */
  cancel(job: JobRecord) {
    // Reading a cancellation body can overlap completion; never overwrite a terminal result.
    job = this.store.get_job(job.id) || job;
    if (job.status === 'queued' || job.status === 'running') {
      job.status = 'cancelled';
      this.store.update_job(job, 'Simulation cancelled; no business transactions occurred.');
    }
    return job;
  }

  /** Shutdown awaits the worker before its owning service closes SQLite. */
  async close() {
    this.stopping = true;
    this.abort.abort();
    await this.task;
  }

  private async run() {
    // Yield once so job creation is acknowledged before progress begins.
    await Promise.resolve();
    while (!this.stopping) {
      const job = this.store.pending_jobs().find(candidate => candidate.mode === 'simulation' && candidate.status === 'queued');
      if (!job) return;
      job.status = 'running';
      this.store.update_job(job, 'Simulation started.');
      try {
        for (const entry of job.cases) {
          for (const stage of simulated_stages.filter((_stage, index) => !job.input.steps || index === 0 || job.input.steps.includes(index + 1))) {
            if (this.stopping || this.store.get_job(job.id)?.status === 'cancelled') break;
            await delay(this.step_delay_ms, undefined, { signal: this.abort.signal });
            if (this.stopping || this.store.get_job(job.id)?.status === 'cancelled') break;
            job.completed_steps++;
            this.store.update_job(job, `SIMULATED TestNo ${entry.test_no}: ${stage}.`);
          }
        }
        if (this.store.get_job(job.id)?.status === 'cancelled') continue;
        job.status = this.stopping ? 'interrupted' : 'completed';
        if (job.status === 'completed') job.result = { simulated: true, business_transactions: 0, completed_cases: job.cases.length };
        this.store.update_job(job, this.stopping ? 'Simulation interrupted by service shutdown.' : 'Simulation completed; no JDE transactions occurred.');
      } catch (error) {
        if (this.store.get_job(job.id)?.status === 'cancelled') continue;
        job.status = this.stopping ? 'interrupted' : 'failed';
        this.store.update_job(job, this.stopping ? 'Simulation interrupted by service shutdown.' : 'Simulation failed; no JDE transactions occurred.');
        if (!this.stopping) console.error('Simulation error:', error instanceof Error ? error.name : 'UnknownError');
      }
    }
  }
}
