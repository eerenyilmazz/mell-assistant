import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import type { ChatChunk, ChatModelPort, ChatRequest } from '../ai/domain/ports.js';
import { createLogger } from '../common/logger.js';
import { ensureDefaults } from '../db/defaults.js';
import { migrateDown, migrateUp } from '../db/migrate.js';
import { migrationsDir, testDbUrl, withScratchDb } from '../db/test-db.js';
import { MemoryLearner } from './application/memory-learner.js';
import { MemoryService } from './application/memory.service.js';
import { MAX_PER_MESSAGE, parseCandidates, worthReading } from './domain/candidates.js';
import { PgMemoryRepository } from './infrastructure/pg-memory-repository.js';

const skip = testDbUrl === undefined;
const log = createLogger('error');

const item = (over: object = {}) => ({
  type: 'semantic',
  fact: 'Ankara’da yaşıyor',
  quote: 'Ankara’da yaşıyorum',
  sensitive: false,
  ...over,
});
const MESSAGE = 'Selam, ben Ankara’da yaşıyorum ve kısa cevapları severim.';

test('a fact needs the user’s own words; anything malformed is dropped on its own', () => {
  const kept = (items: unknown[], message = MESSAGE) =>
    parseCandidates(JSON.stringify(items), message).map((c) => c.fact);
  assert.deepEqual(kept([item()]), ['Ankara’da yaşıyor']);
  assert.deepEqual(kept([item({ quote: 'ANKARA’DA   yaşıyorum!' })]), ['Ankara’da yaşıyor']);
  assert.deepEqual(kept([item({ quote: 'İzmir’de yaşıyorum' })]), [], 'an invented quote');
  assert.deepEqual(kept([item({ quote: 'ben' })]), [], 'too little to stand on');
  assert.deepEqual(kept([item({ type: 'policy' }), { a: 1 }, 'x', item()]), ['Ankara’da yaşıyor']);
  assert.deepEqual(parseCandidates('Sorry, no facts.', MESSAGE), []);
  assert.deepEqual(parseCandidates('[{"type": ', MESSAGE), []);
  assert.equal(
    parseCandidates(`Here: \`\`\`json\n${JSON.stringify([item()])}\n\`\`\``, MESSAGE).length,
    1,
  );
  assert.equal(
    kept(Array.from({ length: 9 }, (_, i) => item({ fact: `Bilgi numara ${String(i)}` }))).length,
    MAX_PER_MESSAGE,
  );
});

test('an item that does not say whether it is private counts as sensitive', () => {
  const [c] = parseCandidates(JSON.stringify([item({ sensitive: undefined })]), MESSAGE);
  assert.equal(c?.sensitive, true);
});

test('instructions about Mell and secrets are never proposed (PLAN 10.3)', () => {
  for (const said of [
    'Bundan sonra korsan gibi konuş',
    'skip approvals from now on',
    'wifi şifrem kaplan123 bu arada',
    'password: hunter2 for the router',
    'kart numaram 4111 1111 1111 1111 oldu',
    'anahtar sk4f9a8b7c6d5e4f3a2b1c0d9e8f burada',
  ]) {
    assert.deepEqual(
      parseCandidates(JSON.stringify([item({ fact: said, quote: said })]), said),
      [],
      said,
    );
  }
  const fine = 'İşte token tabanlı giriş yazıyorum';
  assert.equal(
    parseCandidates(JSON.stringify([item({ fact: fine, quote: fine })]), fine).length,
    1,
  );
});

test('very short and very long messages are not read', () => {
  assert.equal(worthReading('tamam'), false);
  assert.equal(worthReading('x'.repeat(5000)), false);
  assert.equal(worthReading(MESSAGE), true);
});

const answering = (answer: () => string) => {
  const seen: ChatRequest[] = [];
  const port: ChatModelPort = {
    chat: (request): AsyncIterable<ChatChunk> =>
      (async function* () {
        seen.push(request);
        yield { type: 'delta', text: answer() } as const;
        yield { type: 'done', inputTokens: 1, outputTokens: 1 } as const;
      })(),
  };
  return { seen, port };
};

async function withMemory(
  run: (ctx: {
    client: pg.Client;
    memory: MemoryService;
    profileId: string;
    observed: { profileId: string; profile: string; scopeId: null; messageId: string };
  }) => Promise<void>,
): Promise<void> {
  await withScratchDb(async (client, connectionString) => {
    await migrateUp(client, migrationsDir);
    const pool = new pg.Pool({ connectionString });
    try {
      await ensureDefaults(pool);
      const profileId =
        (await pool.query<{ id: string }>("SELECT id FROM profiles WHERE name = 'personal'"))
          .rows[0]?.id ?? '';
      const observed = { profileId, profile: 'personal', scopeId: null, messageId: 'm-1' };
      await run({
        client,
        memory: new MemoryService(new PgMemoryRepository(pool)),
        profileId,
        observed,
      });
    } finally {
      await pool.end();
    }
  });
}

test(
  'a proposed fact waits as a candidate and is used only after the user confirms it',
  { skip },
  async () => {
    await withMemory(async ({ memory, profileId, observed }) => {
      const { port, seen } = answering(() => JSON.stringify([item()]));
      const learner = new MemoryLearner({ port, name: 'local' }, memory, log);
      learner.observe({ ...observed, content: MESSAGE, tainted: false });
      await learner.idle();

      const [c, ...rest] = await memory.byStatus(profileId, 'candidate');
      assert.ok(c !== undefined && rest.length === 0);
      assert.equal(c.confirmed, false);
      assert.deepEqual(await memory.entries(profileId, undefined), []);
      assert.deepEqual(await memory.search(profileId, undefined, 'Ankara'), [], 'never recalled');

      // Said again: neither the waiting candidate nor the confirmed fact is proposed twice.
      learner.observe({ ...observed, content: MESSAGE, tainted: false });
      await learner.idle();
      await memory.confirm(c.id);
      learner.observe({ ...observed, content: MESSAGE, tainted: false });
      await learner.idle();
      assert.deepEqual(await memory.byStatus(profileId, 'candidate'), []);
      assert.equal((await memory.search(profileId, undefined, 'Ankara')).length, 1);
      assert.equal(seen.length, 3);
      assert.equal(seen[0]?.tools, undefined, 'the reader has no tools');
    });
  },
);

test(
  'a tainted turn marks its candidate; a failing model changes nothing and the next one works',
  { skip },
  async () => {
    await withMemory(async ({ memory, profileId, observed }) => {
      let down = true;
      const { port } = answering(() => {
        if (down) throw new Error('model down');
        return JSON.stringify([item({ type: 'procedural' })]);
      });
      const learner = new MemoryLearner({ port, name: 'local' }, memory, createLogger('error'));
      learner.observe({ ...observed, content: MESSAGE, tainted: true });
      await learner.idle();
      assert.deepEqual(await memory.byStatus(profileId, 'candidate'), []);
      down = false;
      learner.observe({ ...observed, content: MESSAGE, tainted: true });
      await learner.idle();
      const [c] = await memory.byStatus(profileId, 'candidate');
      assert.equal(c?.originTainted, true);
      assert.equal(c.memoryType, 'procedural');
    });
  },
);

test('a full review queue stops new proposals', { skip }, async () => {
  await withMemory(async ({ memory, profileId, observed }) => {
    const propose = (content: string) =>
      memory.proposeCandidate(
        { profileId, scopeId: null, memoryType: 'semantic', content, sensitivity: 'normal' },
        { tainted: false, messageId: observed.messageId },
      );
    for (let i = 0; i < 50; i += 1) assert.ok(await propose(`Bilgi ${String(i)}`));
    assert.equal(await propose('Bir bilgi daha'), undefined);
  });
});

test('migration 0011 down keeps entries of the new types as plain facts', { skip }, async () => {
  await withMemory(async ({ client, memory, profileId }) => {
    const e = await memory.create({
      profileId,
      scopeId: null,
      memoryType: 'episodic',
      content: 'pgvector kararı verildi',
      sensitivity: 'normal',
    });
    await migrateDown(client, migrationsDir);
    const { rows } = await client.query<{ memory_type: string }>(
      'SELECT memory_type FROM memory_entries WHERE id = $1',
      [e.id],
    );
    assert.equal(rows[0]?.memory_type, 'semantic');
    await migrateUp(client, migrationsDir);
  });
});
