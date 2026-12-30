import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from './config.js';

test('defaults to loopback', () => {
  assert.equal(loadConfig({}).host, '127.0.0.1');
});

test('refuses a non-loopback host', () => {
  assert.throws(() => loadConfig({ MELL_HOST: '0.0.0.0' }));
});
