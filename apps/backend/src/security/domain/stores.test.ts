import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LaunchTokenStore } from './launch-token.js';
import { SessionStore } from './session-store.js';

test('launch token expires', () => {
  let now = 0;
  const store = new LaunchTokenStore(1000, () => now);
  const token = store.issue();
  now = 1001;
  assert.equal(store.consume(token), false);
});

test('launch token is single use and a new one replaces the old', () => {
  const store = new LaunchTokenStore();
  const first = store.issue();
  const second = store.issue();
  assert.equal(store.consume(first), false);
  assert.equal(store.consume(second), true);
  assert.equal(store.consume(second), false);
});

test('session expires and memory is bounded', () => {
  let now = 0;
  const store = new SessionStore(1000, () => now);
  const first = store.create();
  for (let i = 0; i < 20; i++) store.create();
  assert.equal(store.get(first.id), undefined, 'oldest session evicted');
  const fresh = store.create();
  now = 1001;
  assert.equal(store.get(fresh.id), undefined);
});
