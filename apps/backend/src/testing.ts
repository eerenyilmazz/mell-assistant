import 'reflect-metadata';
import { createServer } from 'node:net';
import type { LightMyRequestResponse } from 'fastify';
import type { AppDeps } from './app.module.js';
import { createApp } from './bootstrap.js';
import { createLogger } from './common/logger.js';
import type { TurnRunner } from './conversation/application/turn-runner.js';
import { LaunchTokenStore } from './security/domain/launch-token.js';

export const UI_ORIGIN = 'http://localhost:5173';
export const HOST = '127.0.0.1:3000';
export const config = {
  host: '127.0.0.1',
  port: 3000,
  databaseUrl: 'postgresql://unused@127.0.0.1:1/unused',
  ollamaUrl: 'http://127.0.0.1:1',
  logLevel: 'error' as const,
  embedModel: null,
  memoryModel: null,
  voice: null,
  uiDir: null,
  uiOrigins: [UI_ORIGIN],
};

type Headers = Record<string, string>;

/** A runner for tests that do not exercise the conversation endpoints. */
export const idleRunner: TurnRunner = {
  run(): never {
    throw new Error('idleRunner was called');
  },
};

const unavailable = (): never => {
  throw new Error('not available in this test');
};

/** Deps for tests that do not exercise conversations or the catalog. */
export const idleDeps: AppDeps = {
  runner: idleRunner,
  conversations: { list: unavailable, create: unavailable, messages: unavailable },
  tools: {
    list: unavailable,
    approve: unavailable,
    runApproved: unavailable,
    serverStatus: () => ({ state: 'none', restarts: 0, since: null }),
  },
  approvals: { pending: unavailable, decide: unavailable },
  packs: { list: unavailable, setState: unavailable },
  updates: { preflight: unavailable },
  voice: { available: () => false, transcribe: unavailable, speak: unavailable },
  activity: { record: unavailable, list: unavailable },
  memory: {
    scopes: unavailable,
    createScope: unavailable,
    entries: unavailable,
    create: unavailable,
    supersede: unavailable,
    remove: unavailable,
    search: unavailable,
    byStatus: unavailable,
    confirm: unavailable,
    exportAll: unavailable,
  },
  catalog: {
    profiles: unavailable,
    providers: unavailable,
    createProvider: unavailable,
    setProviderKey: unavailable,
    deleteProviderKey: unavailable,
    setProviderCap: unavailable,
    spend: unavailable,
    models: unavailable,
    createModel: unavailable,
    usage: unavailable,
  },
};

/** Starts the app without a socket; `request` injects with the right Host by default. */
export async function startTestApp(
  overrides: Partial<typeof config> = {},
  deps: AppDeps = idleDeps,
) {
  const app = await createApp({ ...config, ...overrides }, createLogger('error'), deps);
  await app.init();
  const fastify = app.getHttpAdapter().getInstance();
  await fastify.ready();
  const launchToken = app.get(LaunchTokenStore).issue();

  const request = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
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

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  await new Promise<void>((resolve) =>
    server.close(() => {
      resolve();
    }),
  );
  return port;
}

/** Starts the app on a real loopback socket, for streaming tests that need a live connection. */
export async function startListeningApp(overrides: Partial<AppDeps>) {
  const deps: AppDeps = { ...idleDeps, ...overrides };
  const port = await freePort();
  const app = await createApp({ ...config, port }, createLogger('error'), deps);
  await app.listen(port, '127.0.0.1');
  const base = `http://127.0.0.1:${String(port)}`;
  const launchToken = app.get(LaunchTokenStore).issue();

  const login = async () => {
    const res = await fetch(`${base}/api/session`, {
      method: 'POST',
      headers: { origin: UI_ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify({ launchToken }),
    });
    const csrf = ((await res.json()) as { csrfToken: string }).csrfToken;
    const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    return { cookie, csrf };
  };

  return { app, base, login, close: () => app.close() };
}
