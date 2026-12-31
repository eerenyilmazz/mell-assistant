import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import type { ProviderConfig } from '../ai/domain/ports.js';
import { ConversationService } from '../conversation/application/conversation.service.js';
import { PgConversationRepository } from '../conversation/infrastructure/pg-conversation-repository.js';
import { migrateUp } from '../db/migrate.js';
import { ensureDefaults } from '../db/defaults.js';
import { migrationsDir, testDbUrl, withScratchDb } from '../db/test-db.js';
import { UI_ORIGIN, idleDeps, idleRunner, startTestApp } from '../testing.js';
import { CatalogService } from './application/catalog.service.js';
import { PgCatalogRepository } from './infrastructure/pg-catalog-repository.js';

const skip = testDbUrl === undefined;
const KEY = () => ({ 'idempotency-key': crypto.randomUUID() });

async function withApi(
  run: (api: {
    get: (url: string) => Promise<LightMyRequestResponse>;
    post: (
      url: string,
      body: unknown,
      extra?: Record<string, string>,
    ) => Promise<LightMyRequestResponse>;
    registered: ProviderConfig[];
    pool: pg.Pool;
    put: (url: string, body: unknown) => Promise<LightMyRequestResponse>;
    del: (url: string) => Promise<LightMyRequestResponse>;
    vault: Map<string, string>;
  }) => Promise<void>,
): Promise<void> {
  await withScratchDb(async (client, connectionString) => {
    await migrateUp(client, migrationsDir);
    const pool = new pg.Pool({ connectionString });
    await ensureDefaults(pool);
    const registered: ProviderConfig[] = [];
    const vault = new Map<string, string>();
    const secrets = {
      get: (id: string) => Promise.resolve(vault.get(id) ?? null),
      set: (id: string, v: string) => Promise.resolve(void vault.set(id, v)),
      delete: (id: string) => Promise.resolve(void vault.delete(id)),
    };
    const t = await startTestApp(
      {},
      {
        runner: idleRunner,
        tools: idleDeps.tools,
        approvals: idleDeps.approvals,
        packs: idleDeps.packs,
        updates: idleDeps.updates,
        voice: idleDeps.voice,
        activity: idleDeps.activity,
        conversations: new ConversationService(new PgConversationRepository(pool)),
        memory: idleDeps.memory,
        catalog: new CatalogService(
          new PgCatalogRepository(pool),
          (p) => registered.push(p),
          secrets,
        ),
      },
    );
    const { cookie, csrf } = await t.login();
    const auth = { cookie, origin: UI_ORIGIN };
    try {
      await run({
        pool,
        registered,
        vault,
        put: (url, body) =>
          t.request('PUT', url, {
            headers: { ...auth, 'x-csrf-token': csrf, ...KEY() },
            payload: body,
          }),
        del: (url) => t.request('DELETE', url, { headers: { ...auth, 'x-csrf-token': csrf } }),
        get: (url) => t.request('GET', url, { headers: auth }),
        post: (url, body, extra = KEY()) =>
          t.request('POST', url, {
            headers: { ...auth, 'x-csrf-token': csrf, ...extra },
            payload: body,
          }),
      });
    } finally {
      await t.close();
      await pool.end();
    }
  });
}

test(
  'first run creates an owner, the personal and work profiles with a persona each, and a local provider',
  { skip },
  async () => {
    await withApi(async ({ get, pool }) => {
      const profiles = (await get('/api/profiles')).json<{ items: { name: string }[] }>().items;
      assert.deepEqual(profiles.map((p) => p.name).sort(), ['personal', 'work']);
      const personas = await pool.query<{ n: string }>(
        'SELECT count(DISTINCT profile_id) AS n FROM personas WHERE active',
      );
      assert.equal(Number(personas.rows[0]?.n), 2, 'each profile has an active persona');
      const providers = (await get('/api/ai/providers')).json<{
        items: { dataTier: string; adapter: string }[];
      }>().items;
      assert.deepEqual(
        providers.map((p) => [p.adapter, p.dataTier]),
        [['ollama', 'local']],
      );
      await ensureDefaults(pool);
      assert.equal(
        Number((await pool.query<{ n: string }>('SELECT count(*) AS n FROM users')).rows[0]?.n),
        1,
        'idempotent',
      );
    });
  },
);

test(
  'providers: created with the strictest tier by default; key reference never returned',
  { skip },
  async () => {
    await withApi(async ({ post, get, registered }) => {
      const res = await post('/api/ai/providers', {
        adapter: 'openai-compatible',
        baseUrl: 'https://api.example.com/v1',
        costTier: 'free',
        keyRef: 'secret-service:groq',
      });
      assert.equal(res.statusCode, 201);
      const created = res.json<{ id: string; dataTier: string }>();
      assert.equal(created.dataTier, 'unknown');
      assert.ok(!JSON.stringify(res.json()).includes('secret-service'));
      assert.equal(registered[0]?.id, created.id, 'the running gateway is told');
      assert.equal(registered[0].keyRef, 'secret-service:groq');
      assert.equal((await get('/api/ai/providers')).json<{ items: unknown[] }>().items.length, 2);
    });
  },
);

test(
  'models carry the provider tiers; a model for an unknown provider is rejected',
  { skip },
  async () => {
    await withApi(async ({ post, get }) => {
      const provider = (await get('/api/ai/providers')).json<{ items: { id: string }[] }>()
        .items[0];
      const model = await post('/api/ai/models', { providerId: provider?.id, name: 'qwen3:8b' });
      assert.equal(model.statusCode, 201);
      assert.equal(model.json<{ dataTier: string }>().dataTier, 'local');
      const bad = await post('/api/ai/models', { providerId: crypto.randomUUID(), name: 'x' });
      assert.equal(bad.statusCode, 400);
    });
  },
);

test('conversations: create, list with a cursor, and reject unknown ids', { skip }, async () => {
  await withApi(async ({ post, get }) => {
    const providerId = (await get('/api/ai/providers')).json<{ items: { id: string }[] }>().items[0]
      ?.id;
    const modelId = (await post('/api/ai/models', { providerId, name: 'm' })).json<{ id: string }>()
      .id;
    const profileId = (await get('/api/profiles')).json<{ items: { id: string }[] }>().items[0]?.id;

    for (const title of ['one', 'two', 'three']) {
      assert.equal(
        (await post('/api/conversations', { profileId, modelId, title })).statusCode,
        201,
      );
    }
    const page1 = (await get('/api/conversations?limit=2')).json<{
      items: { title: string }[];
      nextCursor: string | null;
    }>();
    assert.deepEqual(
      page1.items.map((c) => c.title),
      ['three', 'two'],
    );
    assert.ok(page1.nextCursor);
    const page2 = (await get(`/api/conversations?limit=2&cursor=${page1.nextCursor}`)).json<{
      items: { title: string }[];
      nextCursor: string | null;
    }>();
    assert.deepEqual(
      page2.items.map((c) => c.title),
      ['one'],
    );
    assert.equal(page2.nextCursor, null);

    assert.equal(
      (await post('/api/conversations', { profileId: crypto.randomUUID(), modelId })).statusCode,
      400,
    );
    assert.equal((await get('/api/conversations?cursor=%%%')).statusCode, 400);
    assert.equal((await get('/api/conversations?limit=500')).statusCode, 400);
  });
});

test(
  'creating needs an Idempotency-Key and a CSRF token; anonymous reads are rejected',
  { skip },
  async () => {
    await withApi(async ({ post }) => {
      assert.equal((await post('/api/conversations', {}, {})).statusCode, 400);
    });
    await withScratchDb(async (client) => {
      await migrateUp(client, migrationsDir);
      const t = await startTestApp();
      assert.equal((await t.request('GET', '/api/profiles')).statusCode, 401);
      await t.close();
    });
  },
);

test('usage sums tokens per model', { skip }, async () => {
  await withApi(async ({ get, post, pool }) => {
    const providerId = (await get('/api/ai/providers')).json<{ items: { id: string }[] }>().items[0]
      ?.id;
    const modelId = (await post('/api/ai/models', { providerId, name: 'm' })).json<{ id: string }>()
      .id;
    const profileId = (await get('/api/profiles')).json<{ items: { id: string }[] }>().items[0]?.id;
    const conv = (await post('/api/conversations', { profileId, modelId })).json<{ id: string }>()
      .id;
    const persona = (await pool.query<{ id: string }>('SELECT id FROM personas LIMIT 1')).rows[0]
      ?.id;
    const turn = (
      await pool.query<{ id: string }>(
        "INSERT INTO turns (conversation_id, persona_id, correlation_id, idempotency_key) VALUES ($1, $2, 'c', 'k') RETURNING id",
        [conv, persona],
      )
    ).rows[0]?.id;
    for (const [i, o] of [
      [3, 2],
      [5, 4],
    ] as const) {
      await pool.query(
        'INSERT INTO model_usage_logs (turn_id, model_id, input_tokens, output_tokens) VALUES ($1, $2, $3, $4)',
        [turn, modelId, i, o],
      );
    }
    const usage = (await get('/api/ai/usage')).json<{
      items: { calls: number; inputTokens: number; outputTokens: number }[];
    }>().items;
    assert.deepEqual(
      usage.map((u) => [u.calls, u.inputTokens, u.outputTokens]),
      [[2, 8, 6]],
    );
  });
});

test('message history: oldest first, 404 for an unknown conversation', { skip }, async () => {
  await withApi(async ({ get, post, pool }) => {
    const providerId = (await get('/api/ai/providers')).json<{ items: { id: string }[] }>().items[0]
      ?.id;
    const modelId = (await post('/api/ai/models', { providerId, name: 'm' })).json<{ id: string }>()
      .id;
    const profileId = (await get('/api/profiles')).json<{ items: { id: string }[] }>().items[0]?.id;
    const conv = (await post('/api/conversations', { profileId, modelId })).json<{ id: string }>()
      .id;
    const persona = (await pool.query<{ id: string }>('SELECT id FROM personas LIMIT 1')).rows[0]
      ?.id;
    for (const [key, q, a] of [
      ['k1', 'one', 'first answer'],
      ['k2', 'two', 'second answer'],
    ]) {
      const turn = (
        await pool.query<{ id: string }>(
          "INSERT INTO turns (conversation_id, persona_id, correlation_id, idempotency_key, status) VALUES ($1, $2, 'c', $3, 'completed') RETURNING id",
          [conv, persona, key],
        )
      ).rows[0]?.id;
      await pool.query("INSERT INTO messages (turn_id, role, content) VALUES ($1, 'user', $2)", [
        turn,
        q,
      ]);
      await pool.query(
        "INSERT INTO messages (turn_id, role, content) VALUES ($1, 'assistant', $2)",
        [turn, a],
      );
    }
    const items = (await get(`/api/conversations/${conv}/messages`)).json<{
      items: { role: string; content: string }[];
    }>().items;
    assert.deepEqual(
      items.map((m) => m.content),
      ['one', 'first answer', 'two', 'second answer'],
    );
    assert.equal((await get(`/api/conversations/${crypto.randomUUID()}/messages`)).statusCode, 404);
    assert.equal((await get('/api/conversations/not-a-uuid/messages')).statusCode, 404);
  });
});

test(
  'provider keys: write-only, stored in the secret store, never returned',
  { skip },
  async () => {
    await withApi(async ({ post, get, put, del, registered, vault, pool }) => {
      const created = (
        await post('/api/ai/providers', {
          adapter: 'anthropic',
          baseUrl: 'https://api.anthropic.com',
          costTier: 'paid',
          dataTier: 'no-train',
        })
      ).json<{ id: string; hasKey: boolean }>();
      assert.equal(created.hasKey, false);
      const keyUrl = `/api/ai/providers/${created.id}/key`;
      const ref = `mell-provider-${created.id}`;
      assert.equal((await put(keyUrl, { key: 'sk-test-0123456789' })).statusCode, 204);
      assert.equal(vault.get(ref), 'sk-test-0123456789');
      assert.equal(registered.at(-1)?.keyRef, ref, 'the gateway gets the reference');
      const listed = await get('/api/ai/providers');
      assert.doesNotMatch(listed.body, /sk-test/);
      const items = listed.json<{ items: { id: string; hasKey: boolean }[] }>().items;
      assert.ok(items.some((p) => p.id === created.id && p.hasKey));
      const row = (
        await pool.query<{ key_ref: string }>('SELECT key_ref FROM ai_providers WHERE id = $1', [
          created.id,
        ])
      ).rows[0];
      assert.equal(row?.key_ref, ref, 'the database holds a reference only');
      assert.equal((await put(keyUrl, { key: 'short' })).statusCode, 400);
      const unknown = `/api/ai/providers/${crypto.randomUUID()}/key`;
      assert.equal((await put(unknown, { key: 'sk-test-0123456789' })).statusCode, 404);
      assert.equal((await del(keyUrl)).statusCode, 204);
      assert.equal(vault.size, 0);
    });
  },
);
