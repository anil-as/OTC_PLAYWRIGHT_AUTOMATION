const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseArgs, childEnvironment, assess } = require('./check.cjs');

test('accepts an existing simulated suite and rejects live paths and option injection', () => {
  assert.equal(parseArgs(['trailer-seal.spec.ts']), 'trailer-seal.spec.ts');
  assert.equal(parseArgs(['--all']), '--all');
  for (const args of [[], ['../OTC/48/00_OTC48_FULL_WORKFLOW.test.ts'], ['playwright.config.ts'],
    ['missing.spec.ts'], ['--config'], ['--all', '--config=playwright.config.ts'],
    ['trailer-seal.spec.ts', '--config=playwright.config.ts']]) {
    assert.throws(() => parseArgs(args));
  }
});

test('removes inherited JDE inputs and reporter overrides without mutating parent environment', () => {
  const input = { JDE_PASSWORD: 'test-only', OTC48_TEST_NO: '1', PATH: 'tools',
    PLAYWRIGHT_JSON_OUTPUT_FILE: 'elsewhere', PLAYWRIGHT_BROWSERS_PATH: 'browsers' };
  assert.deepEqual(childEnvironment(input, 'report.json'), {
    PATH: 'tools', PLAYWRIGHT_BROWSERS_PATH: 'browsers', PLAYWRIGHT_JSON_OUTPUT_NAME: 'report.json',
  });
  assert.equal(input.JDE_PASSWORD, 'test-only');
});

function report(overrides = {}) {
  return { suites: [{ suites: [{ specs: [{ tests: [{ expectedStatus: 'passed', status: 'expected',
    results: [{ status: 'passed' }], ...overrides }] }] }] }] };
}

test('requires actual passing results and rejects skipped, expected-failure and retried tests', () => {
  assert.equal(assess(report(), 0).accepted, true);
  for (const value of [report({ results: [{ status: 'skipped' }] }),
    report({ expectedStatus: 'failed', results: [{ status: 'failed' }] }),
    report({ status: 'flaky', results: [{ status: 'failed' }, { status: 'passed' }] }),
    report({ results: [] }), { suites: [] }, { ...report(), errors: [{ message: 'cleanup failed' }] }]) {
    assert.equal(assess(value, 0).accepted, false);
  }
  assert.equal(assess(report(), 1).accepted, false);
  assert.equal(assess(report(), null).accepted, false);
});
