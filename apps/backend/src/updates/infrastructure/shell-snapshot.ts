import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import type { Snapshot } from '../application/update-preflight.js';

const run = promisify(execFile);

/** `KEY=value` lines of an env file; comments and blank lines are skipped, nothing is expanded. */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const m = /^\s*([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line);
    if (m?.[1] !== undefined) out[m[1]] = (m[2] ?? '').trim();
  }
  return out;
}

/**
 * Runs `mell-backup.sh backup` with the backup settings (ADR 0025): the same job the nightly timer
 * runs. Arguments go to execFile, never through a shell; the env file holds paths, not secrets
 * (the restic password stays in its own file).
 */
export function shellSnapshot(script: string, envFile: string, timeoutMs = 10 * 60_000): Snapshot {
  return async () => {
    const env = parseEnvFile(await readFile(envFile, 'utf8'));
    await run(script, ['backup'], {
      env: {
        PATH: process.env['PATH'] ?? '/usr/bin:/bin',
        HOME: process.env['HOME'] ?? '',
        ...env,
      },
      timeout: timeoutMs,
    });
  };
}
