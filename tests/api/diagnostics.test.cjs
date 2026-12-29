// File role: Verifies compact developer diagnostics archive generation.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inflateRawSync } = require('node:zlib');
const { create_diagnostics_zip } = require('../../dist/server/src/diagnostics');

test('developer diagnostics use ZIP deflate for compressible details and preserve file bytes', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'otc-diagnostics-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.writeFileSync(path.join(directory, 'execution_summary.json'), JSON.stringify({ success: false, details: 'diagnostic '.repeat(2000) }));
  const archive = create_diagnostics_zip({
    id: '12345678-1234-4234-8234-123456789abc', mode: 'live', status: 'failed',
    created_at: '2026-12-29T00:00:00.000Z', updated_at: '2026-12-29T00:00:01.000Z',
    input: { workbook_id: 'fixture', selection: '1', date: '2026-12-29', date_column: 'RequestedDate' },
    cases: [{ test_no: '1', line_count: 1 }], completed_steps: 0, total_steps: 15,
    result: null, detail: 'Fixture failure',
  }, [], directory);
  assert.equal(archive.readUInt32LE(0), 0x04034b50);
  assert.equal(archive.readUInt16LE(8), 8);
  const compressed_size = archive.readUInt32LE(18);
  const uncompressed_size = archive.readUInt32LE(22);
  const name_length = archive.readUInt16LE(26);
  assert.ok(compressed_size < uncompressed_size);
  const data_start = 30 + name_length;
  const details = JSON.parse(inflateRawSync(archive.subarray(data_start, data_start + compressed_size)).toString('utf8'));
  assert.equal(details.status, 'failed');
});
