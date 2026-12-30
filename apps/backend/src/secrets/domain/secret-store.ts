import { randomBytes } from 'node:crypto';

/** The only thing the backend knows about where secrets live (docs/operations/secrets.md 1). */
export interface SecretStorePort {
  get(id: string): Promise<string | null>;
  set(id: string, value: string): Promise<void>;
  delete(id: string): Promise<void>;
}

export type SecretsMode = 'normal' | 'degraded';

const CANARY_ID = 'mell.canary';

/**
 * Startup self-test: write, read back and delete a random canary. Any failure, a locked
 * store or no answer within `timeoutMs` means degraded mode (local models only).
 */
export async function checkSecretStore(
  store: SecretStorePort,
  timeoutMs = 2000,
): Promise<SecretsMode> {
  const canary = randomBytes(16).toString('hex');
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('secret store timed out'));
    }, timeoutMs);
  });
  try {
    await Promise.race([
      (async () => {
        await store.set(CANARY_ID, canary);
        const back = await store.get(CANARY_ID);
        await store.delete(CANARY_ID);
        if (back !== canary) throw new Error('canary mismatch');
      })(),
      timeout,
    ]);
    return 'normal';
  } catch {
    return 'degraded';
  } finally {
    clearTimeout(timer);
  }
}
