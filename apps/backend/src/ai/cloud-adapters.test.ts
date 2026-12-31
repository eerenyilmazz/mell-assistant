import assert from 'node:assert/strict';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { SecretStorePort } from '../secrets/domain/secret-store.js';
import type { ChatChunk, ChatMessage, ChatRequest, ProviderConfig } from './domain/ports.js';
import { anthropicAdapter, toAnthropic } from './infrastructure/anthropic.adapter.js';
import { openaiCompatibleAdapter } from './infrastructure/openai-compatible.adapter.js';

const secrets: SecretStorePort = {
  get: (id) => Promise.resolve(id === 'key-ref' ? 'test-key' : null),
  set: () => Promise.resolve(),
  delete: () => Promise.resolve(),
};
const src = { kind: 'user-text', tainted: false, sensitive: false } as const;
const live = new AbortController().signal;

interface Seen {
  url: string;
  headers: IncomingMessage['headers'];
  body: Record<string, unknown>;
}

/** A fake provider that answers each request with the given server-sent event lines. */
async function fakeProvider(
  lines: string[],
  run: (baseUrl: string, seen: Seen[]) => Promise<void>,
): Promise<void> {
  const seen: Seen[] = [];
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let raw = '';
    req.on('data', (c: Buffer) => {
      raw += c.toString();
    });
    req.on('end', () => {
      seen.push({
        url: req.url ?? '',
        headers: req.headers,
        body: JSON.parse(raw) as Record<string, unknown>,
      });
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end(lines.join('\n') + '\n');
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${String(port)}`, seen);
  } finally {
    await new Promise<void>((ok) =>
      server.close(() => {
        ok();
      }),
    );
  }
}

const provider = (adapter: ProviderConfig['adapter'], baseUrl: string): ProviderConfig => ({
  id: 'p1',
  adapter,
  baseUrl,
  keyRef: 'key-ref',
  costTier: 'paid',
  dataTier: 'no-train',
  workAllowed: false,
  enabled: true,
});

const collect = async (it: AsyncIterable<ChatChunk>): Promise<ChatChunk[]> => {
  const out: ChatChunk[] = [];
  for await (const c of it) out.push(c);
  return out;
};

const toolTurn: ChatMessage[] = [
  { role: 'system', content: 'Persona', source: { ...src, kind: 'system' } },
  { role: 'user', content: 'İndirilenler?', source: src },
  {
    role: 'assistant',
    content: '',
    toolCalls: [{ id: 'call_1', name: 'filesystem.list', args: { path: 'Downloads' } }],
    source: { ...src, kind: 'tool' },
  },
  {
    role: 'tool',
    toolName: 'filesystem.list',
    toolCallId: 'call_1',
    content: 'a.pdf',
    source: { ...src, kind: 'tool', tainted: true },
  },
];
const request: ChatRequest = {
  model: 'm',
  profile: 'personal',
  messages: toolTurn,
  tools: [{ name: 'filesystem.list', description: 'List.', parameters: { type: 'object' } }],
};

const sse = (o: object): string => `data: ${JSON.stringify(o)}`;

test('OpenAI-compatible: streamed text and a tool call split across chunks', async () => {
  await fakeProvider(
    [
      sse({ choices: [{ delta: { content: 'Bakı' } }] }),
      sse({ choices: [{ delta: { content: 'yorum' } }] }),
      sse({
        choices: [
          {
            delta: {
              tool_calls: [
                { index: 0, id: 'c9', function: { name: 'filesystem__', arguments: '{"pa' } },
              ],
            },
          },
        ],
      }),
      sse({
        choices: [
          {
            delta: {
              tool_calls: [{ index: 0, function: { name: 'read', arguments: 'th":"a.pdf"}' } }],
            },
          },
        ],
      }),
      sse({ choices: [], usage: { prompt_tokens: 12, completion_tokens: 5 } }),
      'data: [DONE]',
    ],
    async (baseUrl, seen) => {
      const port = openaiCompatibleAdapter(secrets)(provider('openai', `${baseUrl}/v1`));
      const chunks = await collect(port.chat(request, live));
      assert.deepEqual(chunks, [
        { type: 'delta', text: 'Bakı' },
        { type: 'delta', text: 'yorum' },
        { type: 'tool_call', call: { id: 'c9', name: 'filesystem.read', args: { path: 'a.pdf' } } },
        { type: 'done', inputTokens: 12, outputTokens: 5 },
      ]);
      const sent = seen.at(0);
      assert.ok(sent);
      assert.equal(sent.url, '/v1/chat/completions');
      assert.equal(sent.headers.authorization, 'Bearer test-key');
      assert.doesNotMatch(JSON.stringify(sent.body), /test-key/);
      const msgs = sent.body['messages'] as Record<string, unknown>[];
      assert.deepEqual(msgs[3], { role: 'tool', tool_call_id: 'call_1', content: 'a.pdf' });
      assert.match(JSON.stringify(msgs[2]), /"name":"filesystem__list"/);
      assert.match(JSON.stringify(sent.body['tools']), /"name":"filesystem__list"/);
    },
  );
});

test('OpenAI-compatible: a missing key or a cut stream fails instead of answering', async () => {
  const noKey = openaiCompatibleAdapter(secrets)({
    ...provider('openai', 'http://127.0.0.1:1'),
    keyRef: 'none',
  });
  await assert.rejects(collect(noKey.chat(request, live)), /No API key/);
  await fakeProvider([sse({ choices: [{ delta: { content: 'yarım' } }] })], async (baseUrl) => {
    const port = openaiCompatibleAdapter(secrets)(provider('openai', baseUrl));
    await assert.rejects(collect(port.chat(request, live)), /without \[DONE\]/);
  });
});

test('Anthropic: messages map to the Messages API shape', () => {
  const { system, messages } = toAnthropic([
    ...toolTurn,
    { role: 'tool', toolName: 'system.status', toolCallId: 'call_2', content: 'ok', source: src },
  ]);
  assert.equal(system, 'Persona');
  assert.deepEqual(messages[1], {
    role: 'assistant',
    content: [
      { type: 'tool_use', id: 'call_1', name: 'filesystem__list', input: { path: 'Downloads' } },
    ],
  });
  // Both results of the turn in one user message.
  assert.deepEqual(messages[2], {
    role: 'user',
    content: [
      { type: 'tool_result', tool_use_id: 'call_1', content: 'a.pdf' },
      { type: 'tool_result', tool_use_id: 'call_2', content: 'ok' },
    ],
  });
  const raw = [{ type: 'thinking', thinking: '', signature: 'sig' }];
  const passed = toAnthropic([
    { role: 'user', content: 'x', source: src },
    { role: 'assistant', content: '', toolCalls: [], providerContent: raw, source: src },
  ]);
  assert.deepEqual(
    passed.messages[1],
    { role: 'assistant', content: raw },
    'thinking blocks unchanged',
  );
});

test('Anthropic: streamed text, a tool call with its id, and the content to hand back', async () => {
  const ev = (type: string, o: object): string[] => [
    `event: ${type}`,
    `data: ${JSON.stringify({ type, ...o })}`,
    '',
  ];
  const message = {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'm',
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage: { input_tokens: 20, output_tokens: 1 },
  };
  await fakeProvider(
    [
      ...ev('message_start', { message }),
      ...ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
      ...ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Bakıyorum.' } }),
      ...ev('content_block_stop', { index: 0 }),
      ...ev('content_block_start', {
        index: 1,
        content_block: { type: 'tool_use', id: 'toolu_1', name: 'filesystem__list', input: {} },
      }),
      ...ev('content_block_delta', {
        index: 1,
        delta: { type: 'input_json_delta', partial_json: '{"path":"Downloads"}' },
      }),
      ...ev('content_block_stop', { index: 1 }),
      ...ev('message_delta', {
        delta: { stop_reason: 'tool_use', stop_sequence: null },
        usage: { output_tokens: 9 },
      }),
      ...ev('message_stop', {}),
    ],
    async (baseUrl, seen) => {
      const port = anthropicAdapter(secrets)(provider('anthropic', baseUrl));
      const chunks = await collect(port.chat(request, live));
      assert.deepEqual(chunks[0], { type: 'delta', text: 'Bakıyorum.' });
      assert.deepEqual(chunks[1], {
        type: 'tool_call',
        call: { id: 'toolu_1', name: 'filesystem.list', args: { path: 'Downloads' } },
      });
      assert.equal(chunks[2]?.type, 'assistant_content');
      assert.deepEqual(chunks.at(-1), { type: 'done', inputTokens: 20, outputTokens: 9 });
      assert.equal(seen.at(0)?.url, '/v1/messages');
      // SDK 1.x sends the key as a bearer token and pins the API version.
      assert.equal(seen.at(0)?.headers.authorization, 'Bearer test-key');
      assert.ok(seen.at(0)?.headers['anthropic-version']);
      assert.doesNotMatch(JSON.stringify(seen.at(0)?.body), /test-key/);
      assert.equal(seen.at(0)?.body['system'], 'Persona');
    },
  );
});
