// Validation for AI-assisted maintenance. This command does not call an AI or edit code.
const { spawnSync } = require('node:child_process');
const { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const ROOT = path.resolve(__dirname, '../..');

function parseArgs(args, root = ROOT) {
  if (args.length === 1 && args[0] === '--all') return '--all';
  if (args.length !== 1 || !/^[a-z0-9][a-z0-9-]*\.spec\.ts$/.test(args[0])) {
    throw new Error('Usage: npm run heal:check -- <existing-regression-suite.spec.ts|--all>. No live paths or extra Playwright options are accepted.');
  }
  const directory = realpathSync(path.join(root, 'tests/regression'));
  const file = path.join(directory, args[0]);
  if (!existsSync(file) || path.dirname(realpathSync(file)) !== directory) {
    throw new Error('Select an existing file directly inside tests/regression.');
  }
  return args[0];
}

function childEnvironment(env, reportFile) {
  const result = { ...env };
  for (const key of Object.keys(result)) {
    if (/^(JDE_|OTC48_|PLAYWRIGHT_|PW_TEST_)/i.test(key) && key !== 'PLAYWRIGHT_BROWSERS_PATH') delete result[key];
  }
  result.PLAYWRIGHT_JSON_OUTPUT_NAME = reportFile;
  return result;
}

function assess(report, exitCode) {
  const tests = [];
  function visit(suite) {
    for (const spec of suite.specs || []) tests.push(...(spec.tests || []));
    for (const nested of suite.suites || []) visit(nested);
  }
  for (const suite of report.suites || []) visit(suite);
  const clean = exitCode === 0 && !(report.errors || []).length && tests.length > 0 &&
    tests.every(test => test.expectedStatus === 'passed' && test.status === 'expected' &&
      test.results?.length === 1 && test.results[0].status === 'passed');
  return { accepted: clean, tests: tests.length,
    message: clean ? 'All selected tests passed once without skips or expected failures.' :
      'Validation rejected: failure, skip, expected failure, retry, missing tests or runner error. Inspect the report; do not weaken checks.' };
}

function main(args) {
  const suite = parseArgs(args);
  const runDirectory = path.join(ROOT, 'test-results/healer', `${Date.now()}-${randomUUID()}`);
  mkdirSync(runDirectory, { recursive: true });
  const reportFile = path.join(runDirectory, 'report.json');
  const cli = path.join(path.dirname(require.resolve('playwright/package.json')), 'cli.js');
  const all = suite === '--all';
  const selection = all ? [] : [suite.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'];
  const deadline = all ? 1800000 : 120000;
  const command = ['test', '--config', 'tests/regression/playwright.config.ts', ...selection,
    '--workers=1', '--retries=0', '--forbid-only', `--max-failures=${all ? 0 : 1}`, `--global-timeout=${deadline}`,
    '--trace=retain-on-failure', '--reporter=list,json', '--output', path.join(runDirectory, 'artifacts')];
  console.log(`[Healer] Simulated suite: ${suite}\n[Healer] Evidence: ${runDirectory}`);
  const child = spawnSync(process.execPath, [cli, ...command], {
    cwd: ROOT, env: childEnvironment(process.env, reportFile), stdio: 'inherit',
    shell: false, timeout: deadline + 30000, windowsHide: true,
  });
  let result;
  try {
    result = assess(JSON.parse(readFileSync(reportFile, 'utf8')), child.status);
  } catch {
    result = { accepted: false, tests: 0, message: 'Missing or unreadable Playwright JSON report; validation failed.' };
  }
  if (child.error || child.signal) {
    result.accepted = false;
    result.message = 'Runner failed or was interrupted; validation failed.';
  }
  writeFileSync(path.join(runDirectory, 'validation.json'), JSON.stringify({ suite, ...result }, null, 2));
  console.log(`[Healer] ${result.message}`);
  return result.accepted ? 0 : 1;
}

module.exports = { parseArgs, childEnvironment, assess };
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(`[Healer] ${error.message}`); process.exitCode = 1; }
}
