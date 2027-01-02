import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../common/api-error.js';
import { CombinedToolServer } from './application/combined-tool-server.js';
import type { ToolServer } from './application/tool-catalog.js';

const server = (names: string[], down = false): ToolServer & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    listDefinitions: async () => {
      if (down) throw new ApiError(503, 'NOT_READY', 'restarting');
      return names.map((name) => ({ name, inputSchema: { type: 'object' } }));
    },
    call: async (name) => {
      calls.push(name);
      return { ok: true };
    },
  };
};
const signal = new AbortController().signal;

test('calls reach the server that offers the tool; a restarting server is left out', async () => {
  const device = server(['apps.launch']);
  const browser = server(['browser.open']);
  const combined = new CombinedToolServer([device, browser]);
  assert.deepEqual(
    (await combined.listDefinitions()).map((d) => d.name),
    ['apps.launch', 'browser.open'],
  );
  await combined.call('browser.open', {}, signal);
  assert.deepEqual([device.calls, browser.calls], [[], ['browser.open']]);

  const partial = new CombinedToolServer([device, server(['browser.open'], true)]);
  assert.deepEqual(
    (await partial.listDefinitions()).map((d) => d.name),
    ['apps.launch'],
  );
  await assert.rejects(
    partial.call('browser.open', {}, signal),
    (e: unknown) => e instanceof ApiError && e.code === 'NOT_READY',
  );
});

test('two servers offering the same tool name fail closed', async () => {
  const combined = new CombinedToolServer([server(['x.y']), server(['x.y'])]);
  await assert.rejects(combined.listDefinitions(), /Two tool servers offer x\.y/);
});

test('the status is restarting while any server is, and up once all are', () => {
  const at = (state: 'up' | 'restarting', restarts: number, since: string): ToolServer => ({
    ...server([]),
    status: () => ({ state, restarts, since }),
  });
  const up = at('up', 1, '2027-01-01T10:00:00.000Z');
  assert.deepEqual(
    new CombinedToolServer([up, at('restarting', 2, '2027-01-01T09:00:00.000Z')]).status(),
    { state: 'restarting', restarts: 3, since: '2027-01-01T09:00:00.000Z' },
  );
  assert.deepEqual(
    new CombinedToolServer([up, at('up', 0, '2027-01-01T08:00:00.000Z'), server([])]).status(),
    { state: 'up', restarts: 1, since: '2027-01-01T10:00:00.000Z' },
  );
  assert.equal(new CombinedToolServer([server([])]).status(), undefined, 'nothing supervised');
});
