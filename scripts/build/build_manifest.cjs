// File role: Builds or packages an application component in build_manifest.cjs.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const release_inputs = ['desktop', 'server', 'scripts', 'src', '.github', 'package.json', 'package-lock.json', 'playwright.config.ts', 'tsconfig.json', 'tsconfig.api.json', 'tests/regression', 'tests/otc/48/00_otc48_full_workflow.test.ts'];
const excluded = name => name === 'build_manifest.json' || name === 'install_complete' || name === 'web_view_setup.exe' || /^(browser_runtime|test_results|test-results|playwright-report|blob-report|tests\/regression)(\/|$)/.test(name);
function files(root, relative = '') {
  return fs.readdirSync(path.join(root, relative), { withFileTypes: true }).flatMap(entry => {
    const name = [relative, entry.name].filter(Boolean).join('/');
    if (excluded(name)) return [];
    if (entry.isSymbolicLink()) throw Error(`Package cannot contain symbolic links: ${name}`);
    return entry.isDirectory() ? files(root, name) : [name];
  }).sort();
}
/** Verify the immutable application files; runtime data must stay outside the package. */
function verify_manifest(root) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'build_manifest.json'), 'utf8'));
  if (typeof manifest.dirty !== 'boolean' || manifest.schema !== 1 || !/^[a-f0-9]{40}$/.test(manifest.commit) || !/^\d+\.\d+\.\d+$/.test(manifest.version)) throw Error('Invalid package build identity.');
  const actual = files(root);
  const expected = Object.keys(manifest.files).sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw Error('Package files differ from the build manifest. Reinstall the complete application.');
  for (const file of expected) {
    if (file.split('/').some(part => part === '..') || path.isAbsolute(file) || !/^[a-f0-9]{64}$/.test(manifest.files[file])) throw Error('Invalid package manifest file.');
    if (hash(path.join(root, file)) !== manifest.files[file]) throw Error(`Package integrity mismatch: ${file}. Reinstall the complete application.`);
  }
  return manifest;
}
function create_manifest(project_root, package_root) {
  const source = fs.readFileSync(path.join(project_root, 'desktop/updates/desktop_updates.cs'), 'utf8');
  const version = source.match(/current_version = "([\d.]+)"/)[1];
  if (!fs.readFileSync(path.join(project_root, 'desktop/application/desktop_app.cs'), 'utf8').includes(`AssemblyVersion("${version}.0")`) || !fs.readFileSync(path.join(project_root, 'scripts/build/setup_build.ps1'), 'utf8').includes(`version = '${version}'`)) throw Error('Desktop, updater and installer versions must match.');
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: project_root, encoding: 'utf8', windowsHide: true }).trim();
  const dirty = !!execFileSync('git', ['status', '--porcelain', '--untracked-files=all', '--', ...release_inputs], { cwd: project_root, encoding: 'utf8', windowsHide: true }).trim();
  const input_files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', ...release_inputs], { cwd: project_root, windowsHide: true }).toString('utf8').split('\0').filter(Boolean);
  const inputs = Object.fromEntries(input_files.filter(file => fs.existsSync(path.join(project_root, file))).map(file => [file, hash(path.join(project_root, file))]));
  const entries = Object.fromEntries(files(package_root).map(file => [file, hash(path.join(package_root, file))]));
  // Every shipped source file and copied compiled API must be identical to the build workspace.
  for (const file of Object.keys(entries).filter(file => /^(server|src|dist|node_modules|scripts)\//.test(file) || ['playwright.config.ts', 'tsconfig.json', 'tsconfig.api.json'].includes(file))) {
    if (!fs.existsSync(path.join(project_root, file)) || entries[file] !== hash(path.join(project_root, file))) throw Error(`Source/package mismatch: ${file}`);
  }
  for (const file of Object.keys(inputs).filter(file => /^server\/src\/.+\.ts$/.test(file) || /^src\/(common|config|pages|utils|workflows)\/.+\.ts$/.test(file))) {
    if (entries[file] !== inputs[file]) throw Error(`Missing or stale workflow source in package: ${file}`);
  }
  fs.writeFileSync(path.join(package_root, 'build_manifest.json'), JSON.stringify({ schema: 1, version, commit, dirty, built_at: new Date().toISOString(), inputs, files: entries }, null, 2));
  return verify_manifest(package_root);
}
/** Detect edits made after the last local build before testing that build. */
function verify_inputs(project_root, manifest) {
  if (!manifest.inputs) throw Error('Rebuild the desktop package to record its source inputs.');
  for (const [file, expected] of Object.entries(manifest.inputs)) {
    if (!fs.existsSync(path.join(project_root, file)) || hash(path.join(project_root, file)) !== expected) throw Error(`Source changed since desktop build: ${file}. Run npm run setup_build.`);
  }
}
module.exports = { verify_manifest, create_manifest, verify_inputs };
if (require.main === module) {
  const [action, root, target] = process.argv.slice(2);
  const manifest = action === 'create' ? create_manifest(path.resolve(root), path.resolve(target)) : action === 'verify' ? verify_manifest(path.resolve(root)) : (() => { throw Error('Use create <project> <package> or verify <package>'); })();
  console.log(`Verified desktop ${manifest.version}, commit ${manifest.commit}, dirty=${manifest.dirty}, ${Object.keys(manifest.files).length} files`);
}
