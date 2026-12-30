import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UI_ORIGIN, startTestApp } from '../testing.js';

const codeOf = (res: { json: () => unknown }) => (res.json() as { code: string }).code;

test('SEC-03: an unauthenticated request is rejected', async () => {
  const t = await startTestApp();
  const res = await t.request('GET', '/api/ready');
  assert.equal(res.statusCode, 401);
  assert.equal(codeOf(res), 'UNAUTHENTICATED');
  assert.match(String(res.headers['content-type']), /problem\+json/);
  await t.close();
});

test('health is public and echoes a safe correlation id', async () => {
  const t = await startTestApp();
  const res = await t.request('GET', '/api/health', { headers: { 'x-correlation-id': 'abc-123' } });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { status: 'UP' });
  assert.equal(res.headers['x-correlation-id'], 'abc-123');
  await t.close();
});

test('an unsafe correlation id is replaced', async () => {
  const t = await startTestApp();
  const res = await t.request('GET', '/api/health', { headers: { 'x-correlation-id': 'bad id!' } });
  assert.notEqual(res.headers['x-correlation-id'], 'bad id!');
  await t.close();
});

test('SEC-03: an unknown Host is rejected, even on health (DNS rebinding)', async () => {
  const t = await startTestApp();
  const res = await t.request('GET', '/api/health', { headers: { host: 'evil.example:3000' } });
  assert.equal(res.statusCode, 403);
  assert.equal(codeOf(res), 'ORIGIN_REJECTED');
  await t.close();
});

test('SEC-03: a cross-origin or origin-less login is rejected and does not burn the token', async () => {
  const t = await startTestApp();
  const cross = await t.request('POST', '/api/session', {
    headers: { origin: 'https://evil.example' },
    payload: { launchToken: t.launchToken },
  });
  assert.equal(cross.statusCode, 403);
  const none = await t.request('POST', '/api/session', { payload: { launchToken: t.launchToken } });
  assert.equal(none.statusCode, 403);
  const ok = await t.login();
  assert.equal(ok.res.statusCode, 201);
  await t.close();
});

test('login sets a hardened cookie and the launch token is single use', async () => {
  const t = await startTestApp();
  const { res, cookie } = await t.login();
  const setCookie = String(res.headers['set-cookie']);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  assert.match(setCookie, /Path=\/api/);
  assert.ok(cookie.startsWith('mell_session='));
  assert.ok(!res.body.includes(cookie.split('=')[1] ?? 'x'), 'session id must not be in the body');

  const again = await t.request('POST', '/api/session', {
    headers: { origin: UI_ORIGIN },
    payload: { launchToken: t.launchToken },
  });
  assert.equal(again.statusCode, 401);
  await t.close();
});

test('a wrong launch token and a malformed body are rejected', async () => {
  const t = await startTestApp();
  const wrong = await t.request('POST', '/api/session', {
    headers: { origin: UI_ORIGIN },
    payload: { launchToken: 'nope' },
  });
  assert.equal(wrong.statusCode, 401);
  const bad = await t.request('POST', '/api/session', {
    headers: { origin: UI_ORIGIN },
    payload: { token: 1 },
  });
  assert.equal(bad.statusCode, 400);
  assert.equal(codeOf(bad), 'VALIDATION_FAILED');
  await t.close();
});

test('a session can read; GET needs no CSRF token', async () => {
  const t = await startTestApp();
  const { cookie } = await t.login();
  const res = await t.request('GET', '/api/ready', { headers: { cookie } });
  assert.equal(res.statusCode, 200);
  await t.close();
});

test('a reloaded page resumes its session; strangers and other sites cannot read the CSRF token', async () => {
  const t = await startTestApp();
  const { cookie, csrf } = await t.login();
  const ok = await t.request('GET', '/api/session', { headers: { cookie, origin: UI_ORIGIN } });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json<{ csrfToken: string }>().csrfToken, csrf);
  assert.equal((await t.request('GET', '/api/session')).statusCode, 401, 'no cookie');
  const foreign = await t.request('GET', '/api/session', {
    headers: { cookie, origin: 'https://evil.example' },
  });
  assert.equal(foreign.statusCode, 403);
  await t.close();
});

test('SEC-03: a mutating request without a valid CSRF token is rejected', async () => {
  const t = await startTestApp();
  const { cookie, csrf } = await t.login();
  const headers = { cookie, origin: UI_ORIGIN };
  const missing = await t.request('DELETE', '/api/session', { headers });
  assert.equal(missing.statusCode, 403);
  assert.equal(codeOf(missing), 'CSRF_INVALID');
  const wrong = await t.request('DELETE', '/api/session', {
    headers: { ...headers, 'x-csrf-token': 'x'.repeat(csrf.length) },
  });
  assert.equal(wrong.statusCode, 403);
  const foreign = await t.request('DELETE', '/api/session', {
    headers: { cookie, origin: 'https://evil.example', 'x-csrf-token': csrf },
  });
  assert.equal(foreign.statusCode, 403);
  assert.equal(codeOf(foreign), 'ORIGIN_REJECTED');
  await t.close();
});

test('logout ends the session', async () => {
  const t = await startTestApp();
  const { cookie, csrf } = await t.login();
  const out = await t.request('DELETE', '/api/session', {
    headers: { cookie, origin: UI_ORIGIN, 'x-csrf-token': csrf },
  });
  assert.equal(out.statusCode, 204);
  const after = await t.request('GET', '/api/ready', { headers: { cookie } });
  assert.equal(after.statusCode, 401);
  await t.close();
});

test('a non-loopback bind is not ready; the detail names the check', async () => {
  const t = await startTestApp({ host: '0.0.0.0' });
  const { cookie } = await t.login();
  const res = await t.request('GET', '/api/ready', { headers: { cookie } });
  assert.equal(res.statusCode, 503);
  assert.match(res.json<{ detail: string }>().detail, /binding/);
  await t.close();
});

test('unknown routes return the problem body without internals', async () => {
  const t = await startTestApp();
  const res = await t.request('GET', '/api/nope');
  assert.equal(res.statusCode, 404);
  assert.equal(codeOf(res), 'NOT_FOUND');
  await t.close();
});
