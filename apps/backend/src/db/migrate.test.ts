import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import pg from 'pg';
import { migrateDown, migrateUp } from './migrate.js';

// Needs a PostgreSQL 18 (uuidv7). CI provides MELL_TEST_DATABASE_URL; locally the test is skipped.
const url = process.env['MELL_TEST_DATABASE_URL'];
const dir = fileURLToPath(new URL('../../migrations', import.meta.url));

const TABLES = [
  'capabilities',
  'users',
  'profiles',
  'personas',
  'ai_providers',
  'ai_models',
  'conversations',
  'turns',
  'messages',
  'model_usage_logs',
  'memory_scopes',
  'memory_embeddings',
  'memory_entries',
  'memory_sources',
  'devices',
  'tool_definitions',
  'approval_requests',
  'activity_logs',
];

async function withScratchDb(run: (client: pg.Client) => Promise<void>): Promise<void> {
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  const name = `mell_test_${String(process.pid)}_${String(Date.now())}`;
  await admin.query(`CREATE DATABASE ${name}`);
  const target = new URL(url ?? '');
  target.pathname = `/${name}`;
  const client = new pg.Client({ connectionString: target.toString() });
  await client.connect();
  try {
    await run(client);
  } finally {
    await client.end();
    await admin.query(`DROP DATABASE ${name}`);
    await admin.end();
  }
}

const tableNames = async (client: pg.Client): Promise<string[]> =>
  (
    await client.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name <> 'schema_migrations' ORDER BY 1",
    )
  ).rows.map((r) => r.table_name);

test(
  'up creates every table; down removes them; up again works',
  { skip: url === undefined },
  async () => {
    await withScratchDb(async (client) => {
      assert.deepEqual(await migrateUp(client, dir), [
        '0001_chat_foundation',
        '0002_memory',
        '0003_tools',
        '0004_approvals',
        '0005_approval_class',
        '0006_activity',
        '0007_memory_embeddings',
        '0008_spend_cap',
        '0009_capabilities',
      ]);
      assert.deepEqual(await tableNames(client), [...TABLES].sort());
      assert.deepEqual(await migrateUp(client, dir), [], 'second run applies nothing');

      assert.equal(await migrateDown(client, dir), '0009_capabilities');
      assert.equal(await migrateDown(client, dir), '0008_spend_cap');
      assert.equal(await migrateDown(client, dir), '0007_memory_embeddings');
      assert.equal(await migrateDown(client, dir), '0006_activity');
      assert.equal(await migrateDown(client, dir), '0005_approval_class');
      assert.equal(await migrateDown(client, dir), '0004_approvals');
      assert.equal(await migrateDown(client, dir), '0003_tools');
      assert.equal(await migrateDown(client, dir), '0002_memory');
      assert.equal(await migrateDown(client, dir), '0001_chat_foundation');
      assert.deepEqual(await tableNames(client), []);
      assert.equal(await migrateDown(client, dir), null);

      assert.deepEqual(await migrateUp(client, dir), [
        '0001_chat_foundation',
        '0002_memory',
        '0003_tools',
        '0004_approvals',
        '0005_approval_class',
        '0006_activity',
        '0007_memory_embeddings',
        '0008_spend_cap',
        '0009_capabilities',
      ]);
    });
  },
);

test(
  'constraints: idempotency key is unique, status and data tier are checked, delete cascades',
  { skip: url === undefined },
  async () => {
    await withScratchDb(async (client) => {
      await migrateUp(client, dir);
      const id = async (sql: string, args: unknown[] = []): Promise<string> =>
        (await client.query<{ id: string }>(sql, args)).rows[0]?.id ?? '';

      const user = await id("INSERT INTO users (username) VALUES ('eren') RETURNING id");
      const profile = await id(
        "INSERT INTO profiles (user_id, name) VALUES ($1, 'personal') RETURNING id",
        [user],
      );
      const persona = await id(
        'INSERT INTO personas (profile_id, version, active) VALUES ($1, 1, true) RETURNING id',
        [profile],
      );
      const provider = await id(
        "INSERT INTO ai_providers (adapter, base_url, cost_tier) VALUES ('ollama', 'http://127.0.0.1:11434', 'free') RETURNING id",
      );
      const model = await id(
        "INSERT INTO ai_models (provider_id, name) VALUES ($1, 'qwen') RETURNING id",
        [provider],
      );
      const conv = await id(
        'INSERT INTO conversations (user_id, profile_id, model_id) VALUES ($1, $2, $3) RETURNING id',
        [user, profile, model],
      );
      const turn = (key: string) =>
        client.query(
          "INSERT INTO turns (conversation_id, persona_id, correlation_id, idempotency_key) VALUES ($1, $2, 'c', $3)",
          [conv, persona, key],
        );

      await turn('k1');
      await assert.rejects(turn('k1'), /unique/i);

      const provTier = (
        await client.query<{ data_tier: string }>(
          'SELECT data_tier FROM ai_providers WHERE id = $1',
          [provider],
        )
      ).rows[0]?.data_tier;
      assert.equal(provTier, 'unknown', 'an unset data tier defaults to the strictest');

      await assert.rejects(client.query("UPDATE turns SET status = 'bogus'"), /check/i);
      await assert.rejects(client.query("UPDATE ai_providers SET data_tier = 'public'"), /check/i);
      await assert.rejects(
        client.query('INSERT INTO personas (profile_id, version, active) VALUES ($1, 2, true)', [
          profile,
        ]),
        /unique/i,
        'one active persona per profile',
      );

      await client.query('DELETE FROM conversations WHERE id = $1', [conv]);
      assert.equal(
        (await client.query('SELECT 1 FROM turns')).rowCount,
        0,
        'turns are deleted with the conversation',
      );
    });
  },
);
