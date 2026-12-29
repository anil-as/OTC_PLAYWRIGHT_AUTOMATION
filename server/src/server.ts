// File role: Implements a local desktop backend responsibility in server.ts.

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { create_api } from './app';
import { create_credential_vault } from './credential_vault';
import { run_local_playwright } from './local_execution';
import { createInterface } from 'node:readline';

// Verify before opening a service or accepting credentials. Installed code is immutable.
let build_identity: { version: string; commit: string; dirty: boolean } | undefined;
if (process.env.OTC48_DESKTOP_MODE === '1') {
  const package_root = resolve(__dirname, '../../..');
  const identity = require(join(package_root, 'scripts/build/build_manifest.cjs')).verify_manifest(package_root);
  build_identity = { version: identity.version, commit: identity.commit, dirty: identity.dirty };
  console.info(`Desktop build ${identity.version}; commit ${identity.commit}; local changes ${identity.dirty}.`);
}

const data_directory = resolve(process.env.OTC48_API_DATA_DIRECTORY || 'api_data');
mkdirSync(data_directory, { recursive: true, mode: 0o700 });
const token_path = join(data_directory, 'api_token');
if (!process.env.OTC48_API_TOKEN && !existsSync(token_path)) {
  writeFileSync(token_path, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
}
const token = process.env.OTC48_API_TOKEN || readFileSync(token_path, 'utf8').trim();
const port = Number(process.env.OTC48_API_PORT || '4310');
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('OTC48_API_PORT must be an integer between 0 and 65535.');
const api = create_api({ data_directory, token, build_identity, local_runner: process.env.OTC48_DESKTOP_MODE === '1' ? run_local_playwright : undefined, credential_vault: process.env.OTC48_DESKTOP_MODE === '1' ? create_credential_vault(data_directory) : undefined });
api.server.once('error', async error => {
  console.error('Local API could not start:', error.message);
  await api.close();
  process.exitCode = 1;
  if (process.env.OTC48_SERVICE_MODE === '1') process.stdin.destroy();
});
api.server.listen(port, '127.0.0.1', () => {
  api.start_queue();
  const address = api.server.address();
  const listening_port = typeof address === 'object' && address ? address.port : port;
  console.info(`Local simulation API: http://127.0.0.1:${listening_port}`);
  console.info(`Workbook screen: http://127.0.0.1:${listening_port}/`);
  console.info(process.env.OTC48_API_TOKEN ? 'Using the configured API token.' : `Local bearer token file: ${token_path}`);
  console.info(process.env.OTC48_DESKTOP_MODE === '1' ? 'Local desktop execution enabled. VPN must be connected on this computer.' : 'Simulation only. No JDE transactions are performed.');
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { void api.close().catch(() => { process.exitCode = 1; }); });
}

// The Windows service owns this private stdin pipe; shutdown never uses a public HTTP endpoint.
if (process.env.OTC48_SERVICE_MODE === '1') {
  const control = createInterface({ input: process.stdin });
  let stopping = false;
  const stop_service = () => {
    if (stopping) return;
    stopping = true;
    control.close();
    process.stdin.destroy();
    void api.close().catch(() => { process.exitCode = 1; });
  };
  control.on('line', line => { if (line === 'shutdown') stop_service(); });
  control.on('close', stop_service);
}
