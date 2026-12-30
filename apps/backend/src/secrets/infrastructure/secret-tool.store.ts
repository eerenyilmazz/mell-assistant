import { execFile } from 'node:child_process';
import type { SecretStorePort } from '../domain/secret-store.js';

const TIMEOUT_MS = 2000;

/** Runs `secret-tool` (libsecret, Secret Service API). The value goes through stdin, never argv. */
function run(args: string[], stdin?: string): Promise<{ code: number; out: string }> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'secret-tool',
      args,
      { timeout: TIMEOUT_MS, encoding: 'utf8' },
      (err, out) => {
        if (err === null) {
          resolve({ code: 0, out });
          return;
        }
        const code = (err as { code?: unknown }).code;
        // 1: not found (lookup) or locked; anything else (ENOENT, timeout) is a hard failure.
        if (code === 1) resolve({ code: 1, out });
        else reject(err instanceof Error ? err : new Error('secret-tool failed'));
      },
    );
    child.stdin?.end(stdin);
  });
}

const attrs = (id: string): string[] => ['service', 'mell', 'id', id];

export class SecretToolStore implements SecretStorePort {
  async get(id: string): Promise<string | null> {
    const r = await run(['lookup', ...attrs(id)]);
    return r.code === 0 ? r.out : null;
  }

  async set(id: string, value: string): Promise<void> {
    const r = await run(['store', '--label=Mell secret', ...attrs(id)], value);
    if (r.code !== 0) throw new Error('secret store refused the write');
  }

  async delete(id: string): Promise<void> {
    await run(['clear', ...attrs(id)]);
  }
}
