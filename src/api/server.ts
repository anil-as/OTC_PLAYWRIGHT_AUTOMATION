import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { create_api } from './app';
import { createInterface } from 'node:readline';

const data_directory = resolve(process.env.OTC48_API_DATA_DIRECTORY || 'api_data');
mkdirSync(data_directory, { recursive: true, mode: 0o700 });
const token_path = join(data_directory, 'api_token');
if (!process.env.OTC48_API_TOKEN && !existsSync(token_path)) {
  writeFileSync(token_path, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
}
const token = process.env.OTC48_API_TOKEN || readFileSync(token_path, 'utf8').trim();
const port = Number(process.env.OTC48_API_PORT || '4310');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('OTC48_API_PORT must be an integer between 1 and 65535.');
const api = create_api({ data_directory, token });
api.server.once('error', async error => {
  console.error('Local API could not start:', error.message);
  await api.close();
  process.exitCode = 1;
  if (process.env.OTC48_SERVICE_MODE === '1') process.stdin.destroy();
});
api.server.listen(port, '127.0.0.1', () => {
  api.start_queue();
  console.info(`Local simulation API: http://127.0.0.1:${port}`);
  console.info(`Workbook screen: http://127.0.0.1:${port}/`);
  console.info(process.env.OTC48_API_TOKEN ? 'Using the configured API token.' : `Local bearer token file: ${token_path}`);
  console.info('Simulation only. JDE login, VPN access and business submissions are not performed.');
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
