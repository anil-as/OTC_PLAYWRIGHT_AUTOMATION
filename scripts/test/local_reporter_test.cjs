// File role: Checks packaged or release behavior in local_reporter_test.cjs.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const LocalReporter = require('../runtime/local_reporter.cjs');

test('process progress is a structured event even when its line arrives in chunks', () => {
  const original_write = process.stdout.write;
  const output = [];
  process.stdout.write = chunk => { output.push(String(chunk)); return true; };
  try {
    const reporter = new LocalReporter();
    reporter.onStdOut(Buffer.from('[Desktop pro'));
    reporter.onStdOut(Buffer.from('cess] 5\n'));
  } finally { process.stdout.write = original_write; }
  assert.deepEqual(output.map(line => JSON.parse(line)), [{ current_process: 5 }]);
});

test('activity streams complete lines and redacts split credentials and terminal controls', () => {
  const previous_password = process.env.JDE_PASSWORD;
  const previous_user = process.env.JDE_USER_ID;
  process.env.JDE_PASSWORD = 'fixture_secret'; process.env.JDE_USER_ID = 'fixture_user';
  const reporter = new LocalReporter();
  const original_write = process.stdout.write;
  const output = [];
  process.stdout.write = chunk => { output.push(String(chunk)); return true; };
  try {
    reporter.onStdOut(Buffer.from('[Sales] Starting\nfixture_'));
    reporter.onStdOut(Buffer.from('secret\nfixture_\u001b[31muser\npassword=hidden_value\n'));
  } finally {
    process.stdout.write = original_write;
    if (previous_password === undefined) delete process.env.JDE_PASSWORD; else process.env.JDE_PASSWORD = previous_password;
    if (previous_user === undefined) delete process.env.JDE_USER_ID; else process.env.JDE_USER_ID = previous_user;
  }
  const messages = output.map(line => JSON.parse(line).activity);
  assert.equal(messages[0], '[Sales] Starting');
  assert.equal(messages[1], '[redacted]'); assert.equal(messages[2], '[redacted]');
  assert.equal(messages[3], 'password=[redacted]');
  assert.ok(!output.join('').includes('fixture_secret'));
});
