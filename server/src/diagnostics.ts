// File role: Builds a downloadable developer bundle for one completed desktop run.

import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import type { JobRecord } from './store';

type ZipEntry = { name: string; data: Buffer };
type BuildIdentity = { version: string; commit: string; dirty: boolean };

function crc32(data: Buffer) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(entries: ZipEntry[]) {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const checksum = crc32(entry.data);
    const compressed = deflateRawSync(entry.data, { level: 6 });
    const use_compressed = compressed.length < entry.data.length;
    const payload = use_compressed ? compressed : entry.data;
    const method = use_compressed ? 8 : 0;
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(0x0800, 6);
    header.writeUInt16LE(method, 8); header.writeUInt32LE(checksum, 14); header.writeUInt32LE(payload.length, 18);
    header.writeUInt32LE(entry.data.length, 22); header.writeUInt16LE(name.length, 26);
    local.push(header, name, payload);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50, 0); directory.writeUInt16LE(20, 4); directory.writeUInt16LE(20, 6);
    directory.writeUInt16LE(0x0800, 8); directory.writeUInt16LE(method, 10); directory.writeUInt32LE(checksum, 16);
    directory.writeUInt32LE(payload.length, 20); directory.writeUInt32LE(entry.data.length, 24);
    directory.writeUInt16LE(name.length, 28); directory.writeUInt32LE(offset, 42);
    central.push(directory, name);
    offset += header.length + name.length + payload.length;
  }
  const central_data = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central_data.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, central_data, end]);
}

/** Include only run metadata, redacted activity, the runner summary, and Playwright trace artifacts. */
export function create_diagnostics_zip(job: JobRecord, events: Array<{ created_at: unknown; message: unknown }>, output_directory: string, build_identity?: BuildIdentity) {
  const safe_events = events.map(event => `${String(event.created_at)}  ${String(event.message)}`
    .replace(/[A-Za-z]:\\[^;\r\n]+/g, '[local path removed]')
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '[id removed]')
    .slice(0, 4_000)).join('\n');
  const details = {
    run_id: job.id, status: job.status, created_at: job.created_at, updated_at: job.updated_at,
    current_process: job.current_process ?? null, completed_steps: job.completed_steps, total_steps: job.total_steps,
    selected_processes: job.input.steps ?? 'full workflow', selected_test_count: job.cases.length,
    error: job.detail ?? '', build: build_identity ?? null,
    runtime: { platform: process.platform, architecture: process.arch, node: process.version },
    trace_note: 'A file under trace/ can contain JDE screen contents and entered business data. Review before sharing.',
  };
  const entries: ZipEntry[] = [
    { name: 'run-details.json', data: Buffer.from(JSON.stringify(details, null, 2)) },
    { name: 'activity.log', data: Buffer.from(safe_events) },
  ];
  const summary_path = join(output_directory, 'execution_summary.json');
  if (existsSync(summary_path)) entries.push({ name: 'execution_summary.json', data: readFileSync(summary_path) });
  const root = resolve(output_directory);
  const visit = (directory: string, depth: number) => {
    if (depth > 3) return;
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      const info = lstatSync(path);
      if (info.isDirectory()) visit(path, depth + 1);
      else if (name === 'trace.zip' && info.size <= 100 * 1024 * 1024) {
        const relative_name = relative(root, path).split(sep).join('/');
        entries.push({ name: `trace/${relative_name}`, data: readFileSync(path) });
      }
    }
  };
  if (existsSync(root)) visit(root, 0);
  if (!entries.some(entry => entry.name.startsWith('trace/'))) {
    entries.push({ name: 'trace/TRACE_NOT_FOUND.txt', data: Buffer.from('No Playwright trace was produced for this run.') });
  }
  return zip(entries);
}
