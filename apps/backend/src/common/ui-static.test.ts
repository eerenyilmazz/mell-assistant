import assert from 'node:assert/strict';
import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import Fastify from 'fastify';
import { loadConfig } from './config.js';
import { serveUi } from './ui-static.js';

const HOSTS = new Set(['127.0.0.1:3000']);

async function app() {
  const base = await mkdtemp(join(tmpdir(), 'mell-ui-'));
  const dir = join(base, 'build');
  await mkdir(join(dir, '_app', 'immutable'), { recursive: true });
  await writeFile(join(dir, 'index.html'), '<!doctype html><title>Mell</title>');
  await writeFile(join(dir, '_app', 'immutable', 'a.js'), 'export {};');
  await writeFile(join(base, 'secret.txt'), 'outside');
  try {
    await symlink(join(base, 'secret.txt'), join(dir, 'link.txt'));
  } catch {
    /* no symlinks on this file system: that case is skipped */
  }
  const f = Fastify();
  await serveUi(f, dir, HOSTS);
  const get = (url: string, host = '127.0.0.1:3000') =>
    f.inject({ method: 'GET', url, headers: { host } });
  return { f, get };
}

test('ADR 0030: the backend serves the built UI and nothing outside it', async () => {
  const { f, get } = await app();
  const page = await get('/');
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /<title>Mell/);
  assert.equal(page.headers['cache-control'], 'no-cache');
  assert.match(String(page.headers['content-security-policy']), /frame-ancestors 'none'/);

  const asset = await get('/_app/immutable/a.js');
  assert.match(String(asset.headers['content-type']), /javascript/);
  assert.match(String(asset.headers['cache-control']), /immutable/);

  // Single-page app: unknown paths get the page; escapes and links outside get it too.
  assert.match((await get('/settings')).body, /<title>Mell/);
  for (const p of [
    '/../secret.txt',
    '/%2e%2e/secret.txt',
    '/..%2fsecret.txt',
    '/link.txt',
    '/%00',
  ]) {
    const res = await get(p);
    assert.doesNotMatch(res.body, /outside/, p);
  }
  // /api is never answered by the UI route, and a foreign Host is refused (DNS rebinding).
  const api = await get('/api/nope');
  assert.equal(api.statusCode, 404);
  assert.match(String(api.headers['content-type']), /problem\+json/);
  assert.equal((await get('/', 'evil.example:3000')).statusCode, 421);
  await f.close();
});

test('a missing build fails at startup; serving the UI adds the backend origin', async () => {
  await assert.rejects(serveUi(Fastify(), join(tmpdir(), 'mell-no-such-ui'), HOSTS));
  const env = { MELL_DATABASE_URL: 'postgres://x@127.0.0.1/x', MELL_PORT: '3100' };
  assert.equal(loadConfig(env).uiDir, null);
  assert.ok(!loadConfig(env).uiOrigins.includes('http://127.0.0.1:3100'));
  const served = loadConfig({ ...env, MELL_UI_DIR: '/opt/mell/ui' });
  assert.equal(served.uiDir, '/opt/mell/ui');
  assert.ok(served.uiOrigins.includes('http://127.0.0.1:3100'));
});
