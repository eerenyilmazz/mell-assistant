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
