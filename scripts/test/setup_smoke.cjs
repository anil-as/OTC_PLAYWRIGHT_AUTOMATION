// File role: Checks packaged or release behavior in setup_smoke.cjs.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const cache = path.resolve('.desktop_cache/setup');
const helper = path.join(cache, 'setup_engine_test.exe');
const compiler = path.join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
execFileSync(compiler, ['/nologo','/target:exe','/platform:x64', `/win32manifest:${path.resolve('desktop/config/app.manifest')}`, `/out:${helper}`,
  '/reference:System.Net.Http.dll','/reference:System.Web.Extensions.dll','/reference:System.IO.Compression.dll',
  '/reference:System.IO.Compression.FileSystem.dll', path.resolve('desktop/setup/setup_engine.cs'),path.resolve('scripts/test/setup_engine_test.cs')], { windowsHide: true, stdio:'inherit' });
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function fixture() {
  fs.mkdirSync('test_results/setup', { recursive: true });
  return fs.mkdtempSync(path.resolve('test_results/setup/installation_'));
}
async function run_engine(directory, manifest, payload, downloads, action = '') {
  const manifest_file = path.join(directory, 'manifest.json'); const report_file = path.join(directory, 'report.json');
  fs.writeFileSync(manifest_file, JSON.stringify(manifest));
  const child = spawn(helper, [manifest_file,payload,path.join(directory,'program'),downloads,report_file,action], { windowsHide: true });
  const timeout = setTimeout(() => child.kill(), 120000);
  try { const [code] = await once(child, 'exit'); return { code, ...JSON.parse(fs.readFileSync(report_file)) }; }
  finally { clearTimeout(timeout); }
}

test('small setup excludes Node and Chromium and installs the real payload from verified cached components', { timeout: 120000 }, async () => {
  const wizard_report = path.join(fixture(),'wizard.json');
  const wizard = spawn(path.resolve('release/otc_setup.exe'), ['--smoke_test',wizard_report], { windowsHide:true });
  const wizard_timeout = setTimeout(() => wizard.kill(),15000);
  try { const [code] = await once(wizard,'exit'); assert.equal(code,0); assert.equal(JSON.parse(fs.readFileSync(wizard_report)).components,4); }
  finally { clearTimeout(wizard_timeout); }
  assert.ok(fs.statSync('release/otc_setup.exe').size < 15 * 1024 * 1024, 'Setup must remain below 15 MB.');
  const manifest = JSON.parse(fs.readFileSync(path.join(cache,'setup_manifest.json'), 'utf8').replace(/^\uFEFF/,''));
  const directory = fixture();
  const installed = await run_engine(directory, manifest, path.join(cache,'application_payload.zip'), path.join(cache,'downloads'));
  assert.equal(installed.success, true, installed.error);
  const installed_identity = require('../build/build_manifest.cjs').verify_manifest(installed.directory);
  const built_identity = JSON.parse(fs.readFileSync('release/desktop_app/build_manifest.json', 'utf8'));
  assert.deepEqual(installed_identity, built_identity, 'Installed code must preserve the exact tested package identity.');
  for (const file of ['otc_automation.exe','credential_vault.exe','runtime/node.exe','Microsoft.Web.WebView2.Core.dll',manifest.components.find(component => component.name.startsWith('chromium-')).target + '/chrome-win64/chrome.exe']) {
    assert.ok(fs.existsSync(path.join(installed.directory,file)), `Missing installed file: ${file}`);
  }
  const { create_playwright_runner } = require(path.join(installed.directory,'dist/server/src/local_execution'));
  const http = require('node:http'); let sign_ins = 0;
  const server = http.createServer((request,response) => {
    response.setHeader('Content-Type','text/html');
    if (request.url === '/dashboard') { sign_ins++; response.end('<button id="drop_mainmenu">Main menu</button>'); }
    else response.end('<input aria-label="User ID"><input aria-label="Password" type="password"><button onclick="location.href=\'/dashboard\'">Sign In</button>');
  });
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  try {
    await create_playwright_runner(`http://127.0.0.1:${server.address().port}/login`)({ action:'login', credentials:{ user_id:'fixture_user',password:'fixture_password' }, output_directory:path.join(directory,'login') });
    assert.equal(sign_ins,1);
  } finally { await new Promise((resolve,reject) => server.close(error => error ? reject(error) : resolve())); }
  const report = path.join(directory,'desktop.json');
  const desktop = spawn(path.join(installed.directory,'otc_automation.exe'), ['--smoke_test',report,'--server_url','local'], { windowsHide:true });
  const timeout = setTimeout(() => desktop.kill(), 40000);
  try { const [code] = await once(desktop,'exit'); assert.equal(code,0); assert.equal(JSON.parse(fs.readFileSync(report)).success,true); }
  finally { clearTimeout(timeout); }
  const repeated = await run_engine(directory, manifest, path.join(cache,'application_payload.zip'), path.join(directory,'empty_cache'));
  assert.equal(repeated.directory, installed.directory, 'Rerunning setup reuses the completed installation.');
  fs.appendFileSync(path.join(installed.directory, 'src/pages/otc/48/09_confirm_load.ts'), '\n// tampered test fixture\n');
  const blocked_data = path.join(directory, 'blocked_data');
  assert.throws(() => execFileSync(path.join(installed.directory, 'runtime/node.exe'), ['dist/server/src/server.js'], {
    cwd: installed.directory, windowsHide: true, timeout: 15000, stdio: 'pipe',
    env: { ...process.env, OTC48_DESKTOP_MODE: '1', OTC48_API_DATA_DIRECTORY: blocked_data },
  }), error => /Package integrity mismatch/.test(String(error.stderr)), 'Modified installed code must stop before accepting credentials.');
  assert.equal(fs.existsSync(blocked_data), false);
});

test('installer rejects corrupt components, unsafe archives and cancelled staging without activation', { timeout: 120000 }, async () => {
  const original = JSON.parse(fs.readFileSync(path.join(cache,'setup_manifest.json'), 'utf8').replace(/^\uFEFF/,''));
  const directory = fixture();
  const component = original.components.find(component => component.name.startsWith('winldd-'));
  const corrupt = { ...original, components:[{ ...component,sha256:'0'.repeat(64) }] };
  const result = await run_engine(directory,corrupt,path.join(cache,'application_payload.zip'),path.join(directory,'downloads'));
  assert.equal(result.success,false); assert.match(result.error,/checksum mismatch/);
  assert.deepEqual(fs.readdirSync(path.join(directory,'program/versions')),[]);
  const cancelled = await run_engine(directory,original,path.join(cache,'application_payload.zip'),path.join(cache,'downloads'),'cancel');
  assert.equal(cancelled.success,false); assert.deepEqual(fs.readdirSync(path.join(directory,'program/versions')),[]);
  // A tiny ZIP containing ../escaped.txt exercises the same production extraction routine.
  const entry_name = Buffer.from('../escaped.txt'); const contents = Buffer.from('fixture');
  let crc = 0xffffffff; for (const byte of contents) { crc ^= byte; for (let i=0;i<8;i++) crc = (crc>>>1) ^ ((crc&1) ? 0xedb88320 : 0); } crc = (crc ^ 0xffffffff)>>>0;
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20,4); local.writeUInt32LE(crc,14); local.writeUInt32LE(contents.length,18); local.writeUInt32LE(contents.length,22); local.writeUInt16LE(entry_name.length,26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20,4); central.writeUInt16LE(20,6); central.writeUInt32LE(crc,16); central.writeUInt32LE(contents.length,20); central.writeUInt32LE(contents.length,24); central.writeUInt16LE(entry_name.length,28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1,8); end.writeUInt16LE(1,10); end.writeUInt32LE(central.length+entry_name.length,12); end.writeUInt32LE(local.length+entry_name.length+contents.length,16);
  const archive = Buffer.concat([local,entry_name,contents,central,entry_name,end]); const payload = path.join(directory,'unsafe.zip'); fs.writeFileSync(payload,archive);
  const unsafe = await run_engine(directory,{...original,payload_sha256:digest(archive),components:[]},payload,path.join(directory,'downloads'));
  assert.equal(unsafe.success,false); assert.match(unsafe.error,/leaves its installation directory/);
  assert.equal(fs.existsSync(path.join(directory,'program/versions/escaped.txt')),false);
});

test('Windows DPAPI encrypts, replaces and clears saved credentials; corruption fails closed', async t => {
  const directory = fixture();
  const { create_credential_vault } = require('../../release/desktop_app/dist/server/src/credential_vault');
  const vault = create_credential_vault(directory);
  const credentials = { user_id:'fixture_user',password:'fixture_password_not_real' };
  assert.equal(await vault.load(),undefined);
  try { await vault.save(credentials); }
  catch (error) {
    if (/exited with code 2\. Current-user Windows DPAPI is unavailable in this process context\./.test(String(error))) {
      return t.skip('This Windows runner cannot access current-user DPAPI from its process context.');
    }
    throw error;
  }
  assert.equal(fs.readFileSync(path.join(directory,'jde_credentials.bin')).includes(Buffer.from(credentials.password)),false);
  assert.deepEqual(await vault.load(),credentials);
  const replacement = { user_id:'replacement',password:'replacement_password' };
  await vault.save(replacement); assert.deepEqual(await vault.load(),replacement);
  fs.writeFileSync(path.join(directory,'jde_credentials.bin'),Buffer.from('corrupted'));
  await assert.rejects(() => vault.load(),/Saved credentials could not be decrypted for this Windows user/);
  await vault.clear(); assert.equal(await vault.load(),undefined);
});
