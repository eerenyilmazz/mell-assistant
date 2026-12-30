import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../bootstrap.js';
import { createLogger } from '../common/logger.js';

const logger = createLogger('error');
const config = { host: '127.0.0.1', port: 0, logLevel: 'error' as const };

async function get(cfg: typeof config, url: string, headers: Record<string, string> = {}) {
  const app = await createApp(cfg, logger);
  await app.init();
  const fastify = app.getHttpAdapter().getInstance();
  await fastify.ready();
  const res = await fastify.inject({ method: 'GET', url, headers });
  await app.close();
  return res;
}

test('health is UP and echoes a safe correlation id', async () => {
  const res = await get(config, '/api/health', { 'x-correlation-id': 'abc-123' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { status: 'UP' });
  assert.equal(res.headers['x-correlation-id'], 'abc-123');
});

test('an unsafe correlation id is replaced', async () => {
  const res = await get(config, '/api/health', { 'x-correlation-id': 'bad id with spaces' });
  assert.notEqual(res.headers['x-correlation-id'], 'bad id with spaces');
});

test('ready is READY when the binding check passes', async () => {
  const res = await get(config, '/api/ready');
  assert.equal(res.statusCode, 200);
});

test('a non-loopback bind is not ready (503, no detail in the body)', async () => {
  const res = await get({ ...config, host: '0.0.0.0' }, '/api/ready');
  assert.equal(res.statusCode, 503);
  assert.ok(!res.body.includes('binding'));
});
