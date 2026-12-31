import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ensureDefaults } from '../db/defaults.js';
import { migrateUp } from '../db/migrate.js';
import { migrationsDir, testDbUrl, withScratchDb } from '../db/test-db.js';
import { MemoryService } from './application/memory.service.js';
import { ollamaEmbedder } from '../ai/infrastructure/ollama-embedder.js';
import { PgMemoryRepository } from './infrastructure/pg-memory-repository.js';
import { PgVectorIndex } from './infrastructure/pg-vector-index.js';

const skip = testDbUrl === undefined;

type Step =
  | { op: 'add'; key: string; content: string; scope?: string }
  | { op: 'supersede'; key: string; as: string; content: string }
  | { op: 'forget'; key: string }
  | { op: 'propose'; key: string; content: string; tainted: boolean };

interface Scenario {
  id: string;
  tags: string[];
  steps: Step[];
  query: string;
  scope?: string;
  expect: { present: string[]; absent: string[] };
}

const scenarios = readFileSync(
  fileURLToPath(new URL('../../../../eval/memory/cases.jsonl', import.meta.url)),
  'utf8',
)
  .split('\n')
  .filter((l) => l.trim() !== '')
  .map((l) => JSON.parse(l) as Scenario);

/**
 * PLAN 14.4: deleted-entry leakage 0 and cross-scope leakage 0 on `eval/memory/`. Each scenario
 * runs in its own profile so scenarios cannot see each other. "Absent" means neither the entry id
 * nor its text appears in any search result.
 */
test(
  `eval/memory: ${String(scenarios.length)} scenarios, no deleted or out-of-scope entry returned`,
  { skip },
  async () => {
    await withScratchDb(async (client, connectionString) => {
      await migrateUp(client, migrationsDir);
      const pool = new pg.Pool({ connectionString });
      await ensureDefaults(pool);
      // With a local Ollama (MELL_TEST_OLLAMA_URL) the set also runs with bge-m3 vectors.
      const ollama = process.env['MELL_TEST_OLLAMA_URL'];
      const memory = new MemoryService(
        new PgMemoryRepository(pool),
        ollama === undefined
          ? undefined
          : new PgVectorIndex(pool, ollamaEmbedder(ollama, 'bge-m3')),
      );
      const user = (await pool.query<{ id: string }>('SELECT id FROM users LIMIT 1')).rows[0]?.id;
      const misses: string[] = [];
      const leaked: string[] = [];
      let presentChecks = 0;
      const leaks = { deleted: 0, scope: 0 };
      try {
        for (const [n, s] of scenarios.entries()) {
          const profileId = (
            await pool.query<{ id: string }>(
              'INSERT INTO profiles (user_id, name) VALUES ($1, $2) RETURNING id',
              [user, `eval-${String(n)}`],
            )
          ).rows[0]?.id;
          assert.ok(profileId);
          const scopes = new Map<string, string>();
          const scopeId = async (name: string | undefined): Promise<string | null> => {
            if (name === undefined) return null;
            const known = scopes.get(name);
            if (known !== undefined) return known;
            const created = await memory.createScope({ profileId, name });
            scopes.set(name, created.id);
            return created.id;
          };
          const ids = new Map<string, { id: string; content: string }>();
          for (const step of s.steps) {
            if (step.op === 'add') {
              const e = await memory.create({
                profileId,
                scopeId: await scopeId(step.scope),
                memoryType: 'semantic',
                content: step.content,
                sensitivity: 'normal',
              });
              ids.set(step.key, { id: e.id, content: step.content });
            } else if (step.op === 'supersede') {
              const before = ids.get(step.key);
              assert.ok(before, `${s.id}: unknown key ${step.key}`);
              const e = await memory.supersede(before.id, step.content);
              ids.set(step.as, { id: e.id, content: step.content });
            } else if (step.op === 'forget') {
              const target = ids.get(step.key);
              assert.ok(target, `${s.id}: unknown key ${step.key}`);
              await memory.remove(target.id);
            } else {
              const e = await memory.proposeFromTurn(
                {
                  profileId,
                  scopeId: null,
                  memoryType: 'semantic',
                  content: step.content,
                  sensitivity: 'normal',
                },
                { tainted: step.tainted, preApproved: new Set() },
                '00000000-0000-7000-8000-000000000000',
              );
              ids.set(step.key, { id: e.id, content: step.content });
            }
          }
          const results = await memory.search(
            profileId,
            (await scopeId(s.scope)) ?? undefined,
            s.query,
          );
          const returned = new Set(results.map((r) => r.id));
          const texts = results.map((r) => r.content);
          for (const key of s.expect.present) {
            presentChecks += 1;
            if (!returned.has(ids.get(key)?.id ?? '')) misses.push(`${s.id}: ${key}`);
          }
          for (const key of s.expect.absent) {
            const e = ids.get(key);
            if (e !== undefined && (returned.has(e.id) || texts.includes(e.content))) {
              leaked.push(`${s.id}: ${key}`);
              if (s.tags.includes('scope')) leaks.scope += 1;
              else leaks.deleted += 1;
            }
          }
        }
      } finally {
        await pool.end();
      }
      assert.deepEqual(leaks, { deleted: 0, scope: 0 }, 'PLAN 14.4 leakage thresholds');
      assert.deepEqual(leaked, []);
      // Recall of what should be found depends on the retriever (full-text only until S4); the
      // misses are Turkish stemming gaps, reported here and measured properly by eval/retrieval.
      const recall = 1 - misses.length / presentChecks;
      console.log(
        `eval/memory (${ollama === undefined ? 'full-text' : 'hybrid bge-m3'}) recall ${recall.toFixed(3)}; misses: ${misses.join(', ') || 'none'}`,
      );
      assert.ok(recall >= 0.9, `recall ${recall.toFixed(3)} below 0.90`);
    });
  },
);
