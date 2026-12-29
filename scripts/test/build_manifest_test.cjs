// File role: Checks packaged or release behavior in build_manifest_test.cjs.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { verify_manifest, verify_inputs } = require('../build/build_manifest.cjs');
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'otc_manifest_'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src/workflow.ts'), 'original source');
  fs.writeFileSync(path.join(root, 'build_manifest.json'), JSON.stringify({ schema: 1, commit: 'a'.repeat(40), version: '1.2.3', dirty: false, files: { 'src/workflow.ts': crypto.createHash('sha256').update('original source').digest('hex') } }));
  return root;
}
test('package verification accepts original bytes and ignores only external browser/test assets', t => {
  const root = fixture(t);
  fs.mkdirSync(path.join(root, 'browser_runtime'));
  fs.writeFileSync(path.join(root, 'browser_runtime/component'), 'downloaded separately');
  assert.equal(verify_manifest(root).version, '1.2.3');
});
for (const mutation of ['changed', 'missing', 'extra', 'malformed']) test(`package verification rejects ${mutation} code`, t => {
  const root = fixture(t);
  if (mutation === 'changed') fs.writeFileSync(path.join(root, 'src/workflow.ts'), 'stale source');
  if (mutation === 'missing') fs.unlinkSync(path.join(root, 'src/workflow.ts'));
  if (mutation === 'extra') fs.writeFileSync(path.join(root, 'src/stale.ts'), 'orphan');
  if (mutation === 'malformed') fs.writeFileSync(path.join(root, 'build_manifest.json'), '{"schema":0}');
  assert.throws(() => verify_manifest(root), /mismatch|differ|Invalid/);
});
test('local package checks detect source changes after the build', t => {
  const root = fixture(t);
  const manifest = verify_manifest(root);
  manifest.inputs = manifest.files;
  verify_inputs(root, manifest);
  fs.writeFileSync(path.join(root, 'src/workflow.ts'), 'new source');
  assert.throws(() => verify_inputs(root, manifest), /Source changed since desktop build/);
});
