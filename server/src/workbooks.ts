// File role: Implements a local desktop backend responsibility in workbooks.ts.

import { parse_run_selection } from '../../src/workflows/otc/48/run_selection';
import { randomUUID, createHash } from 'node:crypto';
import { join, basename } from 'node:path';
import { mkdirSync, writeFileSync, unlinkSync, readFileSync, statSync, copyFileSync, existsSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { read_workflow_test_cases } from '../../src/utils/excel_reader';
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
  if (Object.keys(fields).some(key => !['workbook_id', 'selection', 'date', 'date_column', 'steps', 'runtime_inputs'].includes(key))) {
    throw new ApiError(400, 'invalid_request', 'Unknown request field.');
  }
  const text = (key: string, fallback: string, maximum: number) => {
    if (fields[key] !== undefined && (typeof fields[key] !== 'string' || String(fields[key]).length > maximum)) {
      throw new ApiError(400, 'invalid_request', `${key} must be a string of at most ${maximum} characters.`);
    }
    return fields[key] === undefined ? fallback : String(fields[key]).trim();
  };
  let run_selection;
  try { run_selection = parse_run_selection(fields); } catch (error) { throw new ApiError(400, 'invalid_request', (error as Error).message); }
  return { ...run_selection, workbook_id, selection: text('selection', 'all', 2000), date: text('date', '', 20), date_column: text('date_column', 'RequestedDate', 80) };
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

  /** Create an editable copy for browser uploads; immutable execution snapshots remain separate. */
  editable_path(id: string) {
    const record = this.store.get_workbook(id);
    if (!record) throw new ApiError(404, 'not_found', 'Workbook not found.');
    const directory = join(this.directory, 'editable', id);
    mkdirSync(directory, { recursive: true });
    const path = join(directory, record.file_name);
    if (!existsSync(path)) copyFileSync(this.file_path(id), path);
    return path;
  }

  /** Read the selected local file into a new validated snapshot, never run directly from a mutable file. */
  upload_source(path: string) {
    try {
      if (statSync(path).size > 5 * 1024 * 1024) throw new Error('Workbook exceeds 5 MB.');
      return this.upload(readFileSync(path), basename(path));
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(422, 'workbook_unavailable', 'Cannot read the selected Excel file. Save it in Excel and check that it still exists and is smaller than 5 MB.');
    }
  }

  /** Approval applies to the previewed snapshot; edits require a new preview and explicit approval. */
  check_source(id: string, path: string) {
    try {
      const record = this.store.get_workbook(id);
      if (!record || statSync(path).size > 5 * 1024 * 1024 || createHash('sha256').update(readFileSync(path)).digest('hex') !== record.sha256) {
        throw new Error('Changed workbook');
      }
    } catch {
      throw new ApiError(422, 'workbook_changed', 'The Excel file changed or is unavailable. Save it, preview the selection again and review it before running.');
    }
  }

  /** Preview uses the same schema validation and selection rules as the live Excel reader. */
  preview(input: JobInput) {
    if (!this.store.get_workbook(input.workbook_id)) throw new ApiError(404, 'not_found', 'Workbook not found.');
    return this.read(input);
  }

  /** Read an owned snapshot for the in-app editor; never accept a browser-supplied filesystem path. */
  sheets(id: string) {
    if (!this.store.get_workbook(id)) throw new ApiError(404, 'not_found', 'Workbook not found.');
    const book = XLSX.readFile(this.file_path(id));
    return { sheets: book.SheetNames.map(name => {
      const sheet = book.Sheets[name];
      const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
      if (range.e.r >= 5000 || range.e.c >= 100) throw new ApiError(422, 'editor_limit', 'The in-app editor supports up to 5000 rows and 100 columns per sheet.');
      const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: '' });
      return { name, rows };
    }) };
  }

  /** Apply bounded cell edits to a new validated snapshot. Existing approvals and source files remain immutable. */
  edit(id: string, value: unknown) {
    const record = this.store.get_workbook(id);
    if (!record) throw new ApiError(404, 'not_found', 'Workbook not found.');
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError(400, 'invalid_edit', 'Expected cell edits.');
    const fields = value as { edits?: unknown };
    if (Object.keys(fields).some(key => key !== 'edits') || !Array.isArray(fields.edits) || !fields.edits.length || fields.edits.length > 2000) {
      throw new ApiError(400, 'invalid_edit', 'Save between 1 and 2000 cell edits at a time.');
    }
    const book = XLSX.readFile(this.file_path(id));
    for (const edit of fields.edits) {
      if (!edit || typeof edit !== 'object' || Array.isArray(edit) || Object.keys(edit).some(key => !['sheet', 'cell', 'value'].includes(key))
        || typeof edit.sheet !== 'string' || !Object.hasOwn(book.Sheets, edit.sheet) || typeof edit.cell !== 'string'
        || !/^[A-Z]{1,3}[1-9]\d{0,3}$/.test(edit.cell) || typeof edit.value !== 'string' || edit.value.length > 2000) {
        throw new ApiError(400, 'invalid_edit', 'Invalid sheet, cell address or value.');
      }
      const address = XLSX.utils.decode_cell(edit.cell);
      if (address.r >= 5000 || address.c >= 100) throw new ApiError(400, 'invalid_edit', 'Cell is outside the editor limits.');
      const sheet = book.Sheets[edit.sheet];
      // Treat entered text literally; never create executable spreadsheet formulas.
      sheet[edit.cell] = { t: 's', v: edit.value };
      const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
      range.e.r = Math.max(range.e.r, address.r); range.e.c = Math.max(range.e.c, address.c);
      sheet['!ref'] = XLSX.utils.encode_range(range);
    }
    return this.upload(XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true }), record.file_name);
  }

  /** Resolve only a validated immutable upload and reject the distributed fictional sample before live execution. */
  live_file_path(input: JobInput) {
    if (!this.store.get_workbook(input.workbook_id)) throw new ApiError(404, 'not_found', 'Workbook not found.');
    const file_path = this.file_path(input.workbook_id);
    const entries = read_workflow_test_cases(input.selection, file_path, { date: input.date, date_column: input.date_column });
    const has_sample_value = (value: unknown): boolean => typeof value === 'string' ? /^DEMO(?:$|_)/.test(value) :
      !!value && typeof value === 'object' && Object.values(value).some(has_sample_value);
    if (entries.some(entry => has_sample_value(entry.data))) {
      throw new ApiError(422, 'sample_values', 'Replace all DEMO sample values with your approved JDE test data before running.');
    }
    return file_path;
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
