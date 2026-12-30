import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nonLoopbackPorts } from './check-compose-binding.mjs';

test('loopback bindings pass', () => {
  const yaml =
    'services:\n  a:\n    ports:\n      - "127.0.0.1:5432:5432"\n      - 127.0.0.1:1:1\n';
  assert.deepEqual(nonLoopbackPorts(yaml), []);
});

test('a bare or wildcard port fails', () => {
  const yaml =
    'services:\n  a:\n    ports:\n      - "5432:5432"\n      - "0.0.0.0:80:80"\n    image: x\n';
  assert.deepEqual(nonLoopbackPorts(yaml), ['5432:5432', '0.0.0.0:80:80']);
});

test('list items outside ports are ignored', () => {
  const yaml =
    'services:\n  a:\n    volumes:\n      - data:/x\n    ports:\n      - "127.0.0.1:1:1"\n';
  assert.deepEqual(nonLoopbackPorts(yaml), []);
});
