import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from './config.js';

const DB = { MELL_DATABASE_URL: 'postgresql://mell@127.0.0.1:5432/mell' };

test('defaults to loopback', () => {
  assert.equal(loadConfig({ ...DB }).host, '127.0.0.1');
});

test('refuses a non-loopback host', () => {
  assert.throws(() => loadConfig({ ...DB, MELL_HOST: '0.0.0.0' }));
});

test('fails closed without a database url', () => {
  assert.throws(() => loadConfig({}));
});

test('rejects a UI origin that is not an origin', () => {
  assert.throws(() => loadConfig({ ...DB, MELL_UI_ORIGINS: 'http://localhost:5173/path' }));
});
