import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLogger } from './logger.js';

test('a planted secret and message never appear in log output', () => {
  const lines: string[] = [];
  const log = createLogger('info', { write: (s: string) => void lines.push(s) });
  log.info(
    {
      apiKey: 'SECRET-CANARY-1',
      headers: { authorization: 'Bearer SECRET-CANARY-2', cookie: 'sid=SECRET-CANARY-3' },
      nested: [{ message: 'MESSAGE-CANARY', content: 'CONTENT-CANARY' }],
      correlationId: 'abc',
    },
    'turn started',
  );
  const out = lines.join('');
  for (const canary of ['SECRET-CANARY', 'MESSAGE-CANARY', 'CONTENT-CANARY']) {
    assert.ok(!out.includes(canary), `${canary} leaked`);
  }
  assert.ok(out.includes('"correlationId":"abc"'));
});
