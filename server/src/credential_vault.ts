// File role: Implements a local desktop backend responsibility in credential_vault.ts.

import { spawn } from 'node:child_process';
import { resolve, join } from 'node:path';
import type { LocalCredentials } from './local_execution';

export interface CredentialVault {
  load(): Promise<LocalCredentials | undefined>;
  save(credentials: LocalCredentials): Promise<void>;
  clear(): Promise<void>;
}

/** Windows DPAPI binds the encrypted file to this Windows user; plaintext travels only over private pipes. */
export function create_credential_vault(directory: string): CredentialVault {
  const executable = resolve(__dirname, '../../../credential_vault.exe');
  const file = join(directory, 'jde_credentials.bin');
  const invoke = (action: string, input = '') => new Promise<string>((resolve_result, reject) => {
    const child = spawn(executable, [action, file], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const timer = setTimeout(() => child.kill(), 15000);
    let output = '';
    let diagnostic = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => { output += chunk; if (output.length > 8192) child.kill(); });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => { diagnostic = (diagnostic + chunk).slice(0, 1000); });
    child.stdin.on('error', () => { /* Process exit determines failure; never print the sensitive input. */ });
    child.once('error', error => {
      clearTimeout(timer);
      const code = (error as NodeJS.ErrnoException).code || error.name;
      reject(new Error(`Windows credential helper could not start (${code}).`));
    });
    child.once('exit', code => {
      clearTimeout(timer);
      if (code === 0) resolve_result(output);
      else reject(new Error(`Windows credential helper exited with code ${code}.${diagnostic.trim() ? ` ${diagnostic.trim()}` : ''}`));
    });
    child.stdin.end(input);
  });
  return {
    async load() {
      const value = JSON.parse(await invoke('load'));
      if (value === null) return undefined;
      if (typeof value?.user_id !== 'string' || !value.user_id || value.user_id.length > 128 ||
        typeof value.password !== 'string' || !value.password || value.password.length > 512) throw new Error('Saved credentials are invalid.');
      return { user_id: value.user_id, password: value.password };
    },
    async save(credentials) { await invoke('save', JSON.stringify(credentials)); },
    async clear() { await invoke('clear'); },
  };
}
