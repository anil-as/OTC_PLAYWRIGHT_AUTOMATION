const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { verify_manifest, verify_inputs } = require('./build_manifest.cjs');
const package_root = path.resolve('release/desktop_app');
verify_inputs(process.cwd(), verify_manifest(package_root));
const target = path.join(package_root, 'tests/regression');
fs.mkdirSync(target, { recursive: true });
for (const name of fs.readdirSync('tests/regression').filter(name => name.endsWith('.ts'))) {
  let text = fs.readFileSync(path.join('tests/regression', name), 'utf8');
  text = text.replaceAll('../../src/api/', '../../dist/api/');
  // The distributed app ships full Chromium, not Playwright's separate headless shell.
  if (name === 'playwright.config.ts') text = text.replace('headless: true', "headless: true, channel: 'chromium'");
  fs.writeFileSync(path.join(target, name), text);
}
const result = spawnSync(path.join(package_root, 'runtime/node.exe'), [path.join(package_root, 'node_modules/playwright/cli.js'), 'test', '--config', path.join(target, 'playwright.config.ts'), '--workers=4', '--retries=0', ...process.argv.slice(2)], {
  cwd: package_root, windowsHide: true, stdio: 'inherit',
  env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: path.join(package_root, 'browser_runtime') },
});
if (result.error) throw result.error;
verify_manifest(package_root);
process.exitCode = result.status ?? 1;
