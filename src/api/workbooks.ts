import { randomUUID, createHash } from 'node:crypto';
import { join } from 'node:path';
import { mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { read_workflow_test_cases } from '../utils/excel_reader';
import { ApiStore, type CasePreview, type JobInput } from './store';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

/** Validate an explicit filter contract; credentials and execution commands are never accepted. */
export function job_input(value: unknown, workbook_id: string): JobInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError(400, 'invalid_request', 'Expected a JSON object.');
  const fields = value as Record<string, unknown>;
  if (fields.workbook_id !== undefined && fields.workbook_id !== workbook_id) {
    throw new ApiError(400, 'invalid_request', 'workbook_id does not match the requested workbook.');
  }
  if (Object.keys(fields).some(key => !['workbook_id', 'selection', 'date', 'date_column'].includes(key))) {
    throw new ApiError(400, 'invalid_request', 'Unknown request field. This service supports simulation only.');
  }
  const text = (key: string, fallback: string, maximum: number) => {
    if (fields[key] !== undefined && (typeof fields[key] !== 'string' || String(fields[key]).length > maximum)) {
      throw new ApiError(400, 'invalid_request', `${key} must be a string of at most ${maximum} characters.`);
    }
    return fields[key] === undefined ? fallback : String(fields[key]).trim();
  };
  return { workbook_id, selection: text('selection', 'all', 2000), date: text('date', '', 20), date_column: text('date_column', 'RequestedDate', 80) };
}

/** Store uploaded files under generated IDs, never under client-supplied paths. */
export class Workbooks {
  private readonly directory: string;
  constructor(private readonly store: ApiStore, data_directory: string) {
    this.directory = join(data_directory, 'uploads');
    mkdirSync(this.directory, { recursive: true, mode: 0o700 });
  }

  upload(body: Buffer, file_name: string) {
    if (!/^[^\\/\x00-\x1f]{1,120}\.xlsx$/i.test(file_name) || body.subarray(0, 4).toString('hex') !== '504b0304') {
      throw new ApiError(400, 'invalid_workbook', 'Upload an .xlsx workbook with a plain filename.');
    }
    const id = randomUUID();
    const file_path = this.file_path(id);
    writeFileSync(file_path, body, { flag: 'wx', mode: 0o600 });
    try {
      const cases = this.read({ workbook_id: id, selection: 'all', date: '', date_column: 'RequestedDate' });
      const record = { id, file_name, sha256: createHash('sha256').update(body).digest('hex'), created_at: new Date().toISOString(), case_count: cases.length };
      this.store.add_workbook(record);
      return record;
    } catch (error) {
      unlinkSync(file_path);
      throw error;
    }
  }

  /** Preview uses the same schema validation and selection rules as the live Excel reader. */
  preview(input: JobInput) {
    if (!this.store.get_workbook(input.workbook_id)) throw new ApiError(404, 'not_found', 'Workbook not found.');
    return this.read(input);
  }

  private read(input: JobInput): CasePreview[] {
    const file_path = this.file_path(input.workbook_id);
    try {
      const cases = read_workflow_test_cases(input.selection, file_path, { date: input.date, date_column: input.date_column });
      if (cases.length > 200 || cases.reduce((total, entry) => total + entry.data.details.length, 0) > 2000) {
        throw new Error('Local demo limit: 200 cases and 2000 detail lines per workbook.');
      }
      return cases.map(entry => ({ test_no: entry.data.test_no, line_count: entry.data.details.length }));
    } catch (error) {
      const message = error instanceof Error ? error.message.replaceAll(file_path, 'uploaded workbook') : 'Workbook validation failed.';
      throw new ApiError(422, 'invalid_workbook', message);
    }
  }

  private file_path(id: string) {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new ApiError(404, 'not_found', 'Workbook not found.');
    return join(this.directory, `${id}.xlsx`);
  }
}

/** Generate fictional, schema-compatible input; never distribute a user's operational workbook. */
export function sample_workbook(): Buffer {
  const book = XLSX.utils.book_new();
  const ids = ['1', '2', '3'];
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(ids.map(TestNo => ({
    TestNo, BranchPlant: 'DEMO', SoldTo: 'DEMO_CUSTOMER', ShipTo: 'DEMO_SHIP_TO', CustomerPO: `DEMO_${TestNo}`,
    RequestedDate: '12/15/2026', VehicleType: 'DEMO', ModeOfTrn: 'DEMO', CarrierNumber: 'DEMO',
  }))), 'Header');
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(ids.map(TestNo => ({
    TestNo, LineNo: '1', QuantityOrdered: '1', UnitOfMeasure: 'EA', ItemNumber: 'DEMO_ITEM', UnitPrice: '0', Location: 'DEMO.LOC', LotNumber: `DEMO_LOT_${TestNo}`,
  }))), 'Detail');
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(ids.map(TestNo => ({ TestNo, VehicleID: `DEMO_TRAILER_${TestNo}`, SealNumber: `DEMO_SEAL_${TestNo}` }))), 'Others');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true });
}
