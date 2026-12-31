import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import type { Embedder } from '../ai/infrastructure/ollama-embedder.js';
import { ensureDefaults } from '../db/defaults.js';
import { migrateUp } from '../db/migrate.js';
import { migrationsDir, testDbUrl, withScratchDb } from '../db/test-db.js';
import { MemoryService } from './application/memory.service.js';
import { PgMemoryRepository } from './infrastructure/pg-memory-repository.js';
import { PgVectorIndex } from './infrastructure/pg-vector-index.js';

const skip = testDbUrl === undefined;

/** Texts that mention the same topic word get the same direction: a stand-in for meaning. */
const TOPICS = ['pasaport', 'kedi', 'kira', 'toplantı'];
function fakeEmbedder(state = { down: false }): Embedder {
  return {
    model: 'fake',
    embed: (texts) => {
      if (state.down) return Promise.reject(new Error('model down'));
      return Promise.resolve(
        texts.map((t) => {
          const v = new Array<number>(1024).fill(0);
          const i = TOPICS.findIndex((w) => t.toLocaleLowerCase('tr').includes(w));
          v[i < 0 ? 1023 : i] = 1;
          return v;
        }),
      );
    },
  };
}

async function withMemory(
  run: (
    m: MemoryService,
    profileId: string,
    pool: pg.Pool,
    state: { down: boolean },
  ) => Promise<void>,
): Promise<void> {
  await withScratchDb(async (client, connectionString) => {
    await migrateUp(client, migrationsDir);
    const pool = new pg.Pool({ connectionString });
    await ensureDefaults(pool);
    const state = { down: false };
    const index = new PgVectorIndex(pool, fakeEmbedder(state));
    const m = new MemoryService(new PgMemoryRepository(pool), index, undefined);
    const profileId =
      (await pool.query<{ id: string }>('SELECT id FROM profiles LIMIT 1')).rows[0]?.id ?? '';
    try {
      await run(m, profileId, pool, state);
    } finally {
      await pool.end();
    }
  });
}

const fact = (profileId: string, content: string, scopeId: string | null = null) => ({
  profileId,
  scopeId,
  memoryType: 'semantic' as const,
  content,
  sensitivity: 'normal' as const,
});
const count = async (pool: pg.Pool): Promise<number> =>
  Number(
    (await pool.query<{ n: string }>('SELECT count(*) AS n FROM memory_embeddings')).rows[0]?.n,
  );

test(
  'vectors find what full-text misses; forgetting removes the vector too',
  { skip },
  async () => {
    await withMemory(async (m, profileId, pool) => {
      const e = await m.create(fact(profileId, 'Pasaportum 2029 Haziran’da bitiyor.'));
      await m.create(fact(profileId, 'Kedimin adı Duman.'));
      assert.equal(await count(pool), 2, 'indexed on write');
      // The stemming gap from eval/memory: no shared stem, found by the vector.
      const hits = await m.search(profileId, undefined, 'pasaport bitiş tarihi');
      assert.equal(hits[0]?.id, e.id);
      await m.remove(e.id);
      assert.equal(await count(pool), 1, 'the vector went with the entry');
      const after = await m.search(profileId, undefined, 'pasaport bitiş tarihi');
      assert.ok(after.every((h) => h.id !== e.id));
    });
  },
);

test('vector search keeps the superseded and out-of-scope rules', { skip }, async () => {
  await withMemory(async (m, profileId) => {
    const scope = await m.createScope({ profileId, name: 'A' });
    const other = await m.createScope({ profileId, name: 'B' });
    const old = await m.create(fact(profileId, 'Kira ayın 1’inde.'));
    const corrected = await m.supersede(old.id, 'Kira ayın 5’inde.');
    const scoped = await m.create(fact(profileId, 'Kedimin adı Pamuk.', scope.id));
    const ids = (await m.search(profileId, other.id, 'kira kedi')).map((h) => h.id);
    assert.ok(ids.includes(corrected.id));
    assert.ok(!ids.includes(old.id), 'superseded');
    assert.ok(!ids.includes(scoped.id), 'out of scope');
  });
});

test(
  'with the model down, writes succeed, search falls back, backfill catches up',
  { skip },
  async () => {
    await withMemory(async (m, profileId, pool, state) => {
      state.down = true;
      const e = await m.create(fact(profileId, 'Pasaportum 2029 Haziran’da bitiyor.'));
      assert.equal(await count(pool), 0);
      const hits = await m.search(profileId, undefined, 'Pasaportum ne zaman bitiyor');
      assert.equal(hits[0]?.id, e.id, 'full-text still answers');
      state.down = false;
      assert.equal(await new PgVectorIndex(pool, fakeEmbedder(state)).backfill(), 1);
      assert.equal(await count(pool), 1);
    });
  },
);
