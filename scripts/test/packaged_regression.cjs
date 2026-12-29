// File role: Checks packaged or release behavior in packaged_regression.cjs.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { verify_manifest, verify_inputs } = require('../build/build_manifest.cjs');
const lock_path = path.resolve('.desktop_cache/package_operation.lock');
fs.mkdirSync(path.dirname(lock_path), { recursive: true });
let lock_descriptor;
try {
  lock_descriptor = fs.openSync(lock_path, 'wx');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  const active_pid = Number(fs.readFileSync(lock_path, 'utf8'));
  if (Number.isInteger(active_pid) && active_pid > 0) {
    try { process.kill(active_pid, 0); throw Error(`Package operation already running as PID ${active_pid}.`); }
    catch (process_error) { if (process_error.message.startsWith('Package operation')) throw process_error; }
  }
  fs.rmSync(lock_path, { force: true });
  lock_descriptor = fs.openSync(lock_path, 'wx');
}
fs.writeFileSync(lock_descriptor, String(process.pid));
fs.closeSync(lock_descriptor);
try {
const package_root = path.resolve('release/desktop_app');
verify_inputs(process.cwd(), verify_manifest(package_root));
const target = path.join(package_root, 'tests/regression');
fs.mkdirSync(target, { recursive: true });
for (const name of fs.readdirSync('tests/regression').filter(name => name.endsWith('.ts'))) {
  let text = fs.readFileSync(path.join('tests/regression', name), 'utf8');
  text = text.replaceAll('../../server/src/', '../../dist/server/src/');
  // The distributed app ships full Chromium, not Playwright's separate headless shell.
  if (name === 'playwright.config.ts') text = text.replace('headless: true', "headless: true, channel: 'chromium'");
  fs.writeFileSync(path.join(target, name), text);
}
const result = spawnSync(path.join(package_root, 'runtime/node.exe'), [path.join(package_root, 'node_modules/playwright/cli.js'), 'test', '--config', path.join(target, 'playwright.config.ts'), '--workers=2', '--retries=0', ...process.argv.slice(2)], {
  cwd: package_root, windowsHide: true, stdio: 'inherit',
  env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: path.join(package_root, 'browser_runtime') },
});
if (result.error) throw result.error;
verify_manifest(package_root);
process.exitCode = result.status ?? 1;
} finally {
  fs.rmSync(lock_path, { force: true });
}
