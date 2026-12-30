import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkSecretStore, type SecretStorePort } from './domain/secret-store.js';

class MemoryStore implements SecretStorePort {
  readonly data = new Map<string, string>();
  get(id: string): Promise<string | null> {
    return Promise.resolve(this.data.get(id) ?? null);
  }
  set(id: string, value: string): Promise<void> {
    this.data.set(id, value);
    return Promise.resolve();
  }
  delete(id: string): Promise<void> {
    this.data.delete(id);
    return Promise.resolve();
  }
}

test('a working store passes the canary and leaves nothing behind', async () => {
  const store = new MemoryStore();
  assert.equal(await checkSecretStore(store), 'normal');
  assert.equal(store.data.size, 0);
});

test('a locked store (write fails) starts degraded', async () => {
  const locked: SecretStorePort = {
    get: () => Promise.resolve(null),
    set: () => Promise.reject(new Error('locked')),
    delete: () => Promise.resolve(),
  };
  assert.equal(await checkSecretStore(locked), 'degraded');
});

test('a store that returns a different value is degraded', async () => {
  const wrong: SecretStorePort = {
    get: () => Promise.resolve('other'),
    set: () => Promise.resolve(),
    delete: () => Promise.resolve(),
  };
  assert.equal(await checkSecretStore(wrong), 'degraded');
});

test('a hanging store is detected within the timeout, not as a hang', async () => {
  const hang: SecretStorePort = {
    get: () => new Promise(() => undefined),
    set: () => new Promise(() => undefined),
    delete: () => Promise.resolve(),
  };
  const started = Date.now();
  assert.equal(await checkSecretStore(hang, 100), 'degraded');
  assert.ok(Date.now() - started < 1000);
});
