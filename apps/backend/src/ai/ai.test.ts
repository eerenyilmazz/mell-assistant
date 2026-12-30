import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { ModelGateway } from './application/model-gateway.js';
import { DATA_TIERS, DataTierViolation, type Provenance } from './domain/data-tier.js';
import type { ChatChunk, ChatModelPort, ChatRequest, ProviderConfig } from './domain/ports.js';
import { tierViolation } from './domain/data-tier.js';
import { ollamaAdapter } from './infrastructure/ollama.adapter.js';

const clean: Provenance = { kind: 'user-text', tainted: false, sensitive: false };
const provider = (over: Partial<ProviderConfig>): ProviderConfig => ({
  id: 'p',
  adapter: 'openai-compatible',
  baseUrl: 'http://127.0.0.1:1',
  costTier: 'free',
  dataTier: 'may-train',
  workAllowed: false,
  enabled: true,
  ...over,
});
const request = (sources: Provenance[], profile = 'personal'): ChatRequest => ({
  model: 'm',
  profile,
  messages: sources.map((source) => ({ role: 'user', content: 'x', source })),
});

async function drain(it: AsyncIterable<ChatChunk>): Promise<ChatChunk[]> {
  const out: ChatChunk[] = [];
  for await (const c of it) out.push(c);
  return out;
}

test('SEC-18: may-train and unknown receive only clean user text', () => {
  for (const tier of ['may-train', 'unknown'] as const) {
    assert.equal(tierViolation(tier, 'personal', [clean], false), null);
    for (const kind of ['memory', 'file', 'tool', 'web', 'system'] as const) {
      assert.notEqual(tierViolation(tier, 'personal', [{ ...clean, kind }], false), null, kind);
    }
    assert.notEqual(tierViolation(tier, 'personal', [{ ...clean, tainted: true }], false), null);
    assert.notEqual(tierViolation(tier, 'personal', [{ ...clean, sensitive: true }], false), null);
    assert.notEqual(tierViolation(tier, 'work', [clean], true), null, 'never work');
  }
});

test('local receives everything; no-train needs the profile to allow work data', () => {
  const memory: Provenance = { kind: 'memory', tainted: true, sensitive: true };
  assert.equal(tierViolation('local', 'work', [memory], false), null);
  assert.equal(tierViolation('no-train', 'personal', [memory], false), null);
  assert.notEqual(tierViolation('no-train', 'work', [clean], false), null);
  assert.equal(tierViolation('no-train', 'work', [clean], true), null);
});

test('every tier is covered by a rule', () => {
  assert.equal(DATA_TIERS.length, 4);
});

test('a violation stops the call before any adapter exists', async () => {
  let created = 0;
  const gateway = new ModelGateway({
    'openai-compatible': () => {
      created++;
      return { chat: () => (async function* () {})() };
    },
  });
  gateway.register(provider({}));
  const memory: Provenance = { kind: 'memory', tainted: false, sensitive: false };
  assert.throws(
    () => gateway.chat('p', request([clean, memory]), new AbortController().signal),
    DataTierViolation,
  );
  assert.equal(created, 0);
});

test('provider switch is configuration: a new provider on an existing adapter needs no code', async () => {
  const seen: string[] = [];
  const fake = (p: ProviderConfig): ChatModelPort => ({
    chat: () =>
      (async function* () {
        seen.push(p.id);
        yield { type: 'done', inputTokens: 1, outputTokens: 1 } as const;
      })(),
  });
  const gateway = new ModelGateway({ 'openai-compatible': fake });
  gateway.register(provider({ id: 'groq', dataTier: 'may-train' }));
  gateway.register(provider({ id: 'openrouter', dataTier: 'no-train' }));
  const signal = new AbortController().signal;
  await drain(gateway.chat('groq', request([clean]), signal));
  await drain(gateway.chat('openrouter', request([clean]), signal));
  assert.deepEqual(seen, ['groq', 'openrouter']);
});

test('a disabled or unknown provider is refused', () => {
  const gateway = new ModelGateway({});
  gateway.register(provider({ id: 'off', enabled: false }));
  const signal = new AbortController().signal;
  assert.throws(() => gateway.chat('off', request([clean]), signal));
  assert.throws(() => gateway.chat('missing', request([clean]), signal));
});

async function withOllama(
  lines: string[],
  run: (baseUrl: string, bodies: string[]) => Promise<void>,
): Promise<void> {
  const bodies: string[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => {
      bodies.push(body);
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.end(lines.join('\n') + '\n');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  try {
    await run(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}`, bodies);
  } finally {
    server.close();
  }
}

test('Ollama adapter streams deltas and usage, and sends no provenance', async () => {
  const lines = [
    JSON.stringify({ message: { content: 'Mer' }, done: false }),
    JSON.stringify({ message: { content: 'haba' }, done: false }),
    JSON.stringify({ done: true, prompt_eval_count: 5, eval_count: 2 }),
  ];
  await withOllama(lines, async (baseUrl, bodies) => {
    const port = ollamaAdapter(provider({ adapter: 'ollama', baseUrl, dataTier: 'local' }));
    const chunks = await drain(port.chat(request([clean]), new AbortController().signal));
    assert.deepEqual(chunks, [
      { type: 'delta', text: 'Mer' },
      { type: 'delta', text: 'haba' },
      { type: 'done', inputTokens: 5, outputTokens: 2 },
    ]);
    assert.ok(!bodies[0]?.includes('tainted'), 'provenance must not leave the backend');
  });
});

test('Ollama adapter rejects a malformed stream line', async () => {
  await withOllama([JSON.stringify({ message: { content: 5 } })], async (baseUrl) => {
    const port = ollamaAdapter(provider({ adapter: 'ollama', baseUrl, dataTier: 'local' }));
    await assert.rejects(drain(port.chat(request([clean]), new AbortController().signal)));
  });
});

test('Ollama adapter fails when the stream ends without done', async () => {
  await withOllama([JSON.stringify({ message: { content: 'x' } })], async (baseUrl) => {
    const port = ollamaAdapter(provider({ adapter: 'ollama', baseUrl, dataTier: 'local' }));
    await assert.rejects(drain(port.chat(request([clean]), new AbortController().signal)), /done/);
  });
});
