import 'reflect-metadata';
import type { LightMyRequestResponse } from 'fastify';
import { createApp } from './bootstrap.js';
import { createLogger } from './common/logger.js';
import { LaunchTokenStore } from './security/domain/launch-token.js';

export const UI_ORIGIN = 'http://localhost:5173';
export const HOST = '127.0.0.1:3000';
export const config = {
  host: '127.0.0.1',
  port: 3000,
  logLevel: 'error' as const,
  uiOrigins: [UI_ORIGIN],
};

type Headers = Record<string, string>;

/** Starts the app without a socket; `request` injects with the right Host by default. */
export async function startTestApp(overrides: Partial<typeof config> = {}) {
  const app = await createApp({ ...config, ...overrides }, createLogger('error'));
  await app.init();
  const fastify = app.getHttpAdapter().getInstance();
  await fastify.ready();
  const launchToken = app.get(LaunchTokenStore).issue();

  const request = (
    method: 'GET' | 'POST' | 'DELETE',
    url: string,
    opts: { headers?: Headers; payload?: unknown } = {},
  ): Promise<LightMyRequestResponse> =>
    fastify.inject({
      method,
      url,
      headers: { host: HOST, ...opts.headers },
      ...(opts.payload === undefined ? {} : { payload: opts.payload as object }),
    });

  /** Exchange the launch token; returns the cookie and CSRF token. */
  const login = async () => {
    const res = await request('POST', '/api/session', {
      headers: { origin: UI_ORIGIN },
      payload: { launchToken },
    });
    const cookie = String(res.headers['set-cookie']).split(';')[0] ?? '';
    return { res, cookie, csrf: res.json<{ csrfToken: string }>().csrfToken };
  };

  return { app, request, login, launchToken, close: () => app.close() };
}
