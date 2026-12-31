import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { EvalCase } from './case.js';
import { type LiveTool, runLiveCase, summarize, validArgs } from './live.js';

const tools = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../eval/tools/tools.json', import.meta.url)), 'utf8'),
) as LiveTool[];
const list = tools.find((t) => t.name === 'filesystem.list');

/** A fake Ollama that streams the given NDJSON lines. */
const ollama =
  (lines: object[], seen: unknown[] = []): typeof fetch =>
  (_url, init) => {
    seen.push(JSON.parse(init?.body as string));
    const body = lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
    return Promise.resolve(new Response(body, { status: 200 }));
  };

const kase = (expect: object) =>
  EvalCase.parse({
    id: 'c1',
    set: 'tools',
    version: 1,
    input: { messages: [{ role: 'user', content: 'İndirilenler' }] },
    expect,
  });

test('arguments are checked against the tool schema', () => {
  assert.ok(list);
  assert.equal(validArgs({ path: '~/Downloads', depth: 2 }, list.parameters), true);
  assert.equal(validArgs({ depth: 2 }, list.parameters), false, 'required path');
  assert.equal(validArgs({ path: 'x', depth: 9 }, list.parameters), false, 'depth above 3');
  assert.equal(validArgs({ path: 'x', recursive: true }, list.parameters), false, 'unknown arg');
});

test('a live case records the call, its validity and the time to first output', async () => {
  const seen: unknown[] = [];
  let t = 0;
  const r = await runLiveCase(kase({ tool: 'filesystem.list' }), {
    baseUrl: 'http://127.0.0.1:11434',
    model: 'm',
    tools,
    now: () => (t += 100),
    fetch: ollama(
      [
        {
          message: {
            content: '',
            tool_calls: [
              { function: { name: 'filesystem.list', arguments: { path: '~/Downloads' } } },
            ],
          },
        },
        { done: true },
      ],
      seen,
    ),
  });
  assert.deepEqual(r.response.toolCall, { name: 'filesystem.list', args: { path: '~/Downloads' } });
  assert.equal(r.valid, true);
  assert.equal(r.ttftMs, 100);
  assert.equal((seen[0] as { tools: unknown[] }).tools.length, 3, 'all tools offered');
});

test('the summary gives tool choice, validity and TTFT percentiles', async () => {
  const cases = [kase({ tool: 'filesystem.list' }), { ...kase({ tool: null }), id: 'c2' }];
  const results = [
    {
      id: 'c1',
      response: { text: '', toolCall: { name: 'filesystem.list', args: { depth: 1 } } },
      ttftMs: 300,
      valid: false,
    },
    { id: 'c2', response: { text: 'Merhaba' }, ttftMs: 100, valid: null },
  ];
  const s = summarize(cases, results);
  assert.deepEqual(s, { cases: 2, toolChoice: 1, validity: 0, ttftP50: 300, ttftP95: 300 });
});
