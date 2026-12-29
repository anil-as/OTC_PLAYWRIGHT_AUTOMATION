// File role: Checks locator-healing support in check.cjs.

// Validation for AI-assisted maintenance. This command does not call an AI or edit code.
const { spawnSync: spawn_sync } = require('node:child_process');
const { existsSync: exists_sync, mkdirSync: mkdir_sync, readFileSync: read_file_sync, realpathSync: realpath_sync, writeFileSync: write_file_sync } = require('node:fs');
const path = require('node:path');
const { randomUUID: random_uuid } = require('node:crypto');
const root_directory = path.resolve(__dirname, '../..');

function parse_args(args, root = root_directory) {
  if (args.length === 1 && args[0] === '--all') return '--all';
  if (args.length !== 1 || !/^[a-z][a-z0-9_]*\.spec\.ts$/.test(args[0])) {
    throw new Error('Usage: npm run heal_check -- <existing_regression_suite.spec.ts|--all>. No live paths or extra Playwright options are accepted.');
  }
  const directory = realpath_sync(path.join(root, 'tests/regression'));
  const file = path.join(directory, args[0]);
  if (!exists_sync(file) || path.dirname(realpath_sync(file)) !== directory) {
    throw new Error('Select an existing file directly inside tests/regression.');
  }
  return args[0];
}

function child_environment(env, report_file) {
  const result = { ...env };
  for (const key of Object.keys(result)) {
    if (/^(JDE_|OTC48_|PLAYWRIGHT_|PW_TEST_)/i.test(key) && key !== 'PLAYWRIGHT_BROWSERS_PATH') delete result[key];
  }
  result.PLAYWRIGHT_JSON_OUTPUT_NAME = report_file;
  return result;
}

function assess(report, exit_code) {
  const tests = [];
  function visit(suite) {
    for (const spec of suite.specs || []) tests.push(...(spec.tests || []));
    for (const nested of suite.suites || []) visit(nested);
  }
  for (const suite of report.suites || []) visit(suite);
  const clean = exit_code === 0 && !(report.errors || []).length && tests.length > 0 &&
    tests.every(test => test.expectedStatus === 'passed' && test.status === 'expected' &&
      test.results?.length === 1 && test.results[0].status === 'passed');
  return { accepted: clean, tests: tests.length,
    message: clean ? 'All selected tests passed once without skips or expected failures.' :
      'Validation rejected: failure, skip, expected failure, retry, missing tests or runner error. Inspect the report; do not weaken checks.' };
}

function main(args) {
  const suite = parse_args(args);
  const run_directory = path.join(root_directory, 'test_results/healer', `${Date.now()}-${random_uuid()}`);
  mkdir_sync(run_directory, { recursive: true });
  const report_file = path.join(run_directory, 'report.json');
  const cli = path.join(path.dirname(require.resolve('playwright/package.json')), 'cli.js');
  const all = suite === '--all';
  const selection = all ? [] : [suite.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'];
  const deadline = all ? 1800000 : 120000;
  const command = ['test', '--config', 'tests/regression/playwright.config.ts', ...selection,
    '--workers=1', '--retries=0', '--forbid-only', `--max-failures=${all ? 0 : 1}`, `--global-timeout=${deadline}`,
    '--trace=retain-on-failure', '--reporter=list,json', '--output', path.join(run_directory, 'artifacts')];
  console.log(`[Healer] Simulated suite: ${suite}\n[Healer] Evidence: ${run_directory}`);
  const child = spawn_sync(process.execPath, [cli, ...command], {
    cwd: root_directory, env: child_environment(process.env, report_file), stdio: 'inherit',
    shell: false, timeout: deadline + 30000, windowsHide: true,
  });
  let result;
  try {
    result = assess(JSON.parse(read_file_sync(report_file, 'utf8')), child.status);
  } catch {
    result = { accepted: false, tests: 0, message: 'Missing or unreadable Playwright JSON report; validation failed.' };
  }
  if (child.error || child.signal) {
    result.accepted = false;
    result.message = 'Runner failed or was interrupted; validation failed.';
  }
  write_file_sync(path.join(run_directory, 'validation.json'), JSON.stringify({ suite, ...result }, null, 2));
  console.log(`[Healer] ${result.message}`);
  return result.accepted ? 0 : 1;
}

module.exports = { parse_args: parse_args, child_environment: child_environment, assess };
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(`[Healer] ${error.message}`); process.exitCode = 1; }
}
