import assert from 'node:assert/strict';
import { delimiter } from 'node:path';
import { test } from 'node:test';
import pg from 'pg';
import { PgApprovalRepository } from '../approvals/infrastructure/pg-approval-repository.js';
import { ApiError } from '../common/api-error.js';
import { ensureDefaults } from '../db/defaults.js';
import { migrateUp } from '../db/migrate.js';
import { migrationsDir, testDbUrl, withScratchDb } from '../db/test-db.js';
import { CombinedToolServer } from './application/combined-tool-server.js';
import { ProfileToolServer } from './application/profile-tool-server.js';
import { ToolCatalog, type ToolServer } from './application/tool-catalog.js';
import { foldersByProfile } from './domain/profile-folders.js';
import { PgToolRepository } from './infrastructure/pg-tool-repository.js';

const skip = testDbUrl === undefined;
const signal = new AbortController().signal;
const same = (p: string) => p;
const list = (...paths: string[]) => paths.join(delimiter);

const server = (description = 'Read a file.', down = false): ToolServer & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    listDefinitions: async () => {
      if (down) throw new ApiError(503, 'NOT_READY', 'restarting');
      return [{ name: 'filesystem.read', description, inputSchema: { type: 'object' } }];
    },
    call: async (_name, args) => {
      calls.push(String(args['path']));
      return { content: [{ type: 'text', text: 'ok' }] };
    },
  };
};
const code = (c: string) => (e: unknown) => e instanceof ApiError && e.code === c;

test('each profile gets its own folders; work has none until it is set', () => {
  const both = foldersByProfile(
    { MELL_FS_ROOTS: list('/h/Docs', '/h/Down'), MELL_FS_ROOTS_WORK: '/h/Work' },
    same,
  );
  assert.deepEqual(both.get('personal'), ['/h/Docs', '/h/Down']);
  assert.deepEqual(both.get('work'), ['/h/Work']);
  assert.deepEqual(foldersByProfile({ MELL_FS_ROOTS: '/h/Docs' }, same).get('work'), []);
});

test('overlapping folders are refused in both directions and through a symlink', () => {
  const check = (personal: string, work: string, resolve = same) =>
    foldersByProfile({ MELL_FS_ROOTS: personal, MELL_FS_ROOTS_WORK: work }, resolve);
  assert.throws(() => check('/h/Docs', '/h/Docs'), /must not overlap/);
  assert.throws(() => check('/h/Docs', '/h/Docs/work'), /must not overlap/);
  assert.throws(() => check('/h/Work/me', '/h/Work'), /must not overlap/);
  assert.throws(
    () => check('/h/Docs', '/link', (p) => (p === '/link' ? '/h/Docs/w' : p)),
    /must not overlap/,
  );
  assert.doesNotThrow(() => check('/h/Docs', '/h/Docs-work'), 'a shared name prefix is fine');
  assert.doesNotThrow(() => check(list('/h/Docs', '/h/Docs/a'), ''), 'one profile may nest');
});

test('profiles must offer the same definitions; a restarting one is left out', async () => {
  const mixed = new ProfileToolServer(
    new Map([
      ['p', server()],
      ['w', server('Something else.')],
    ]),
  );
  await assert.rejects(mixed.listDefinitions(), /different tool definitions/);

  const up = server();
  const partial = new ProfileToolServer(
    new Map([
      ['p', server(undefined, true)],
      ['w', up],
    ]),
  );
  assert.equal((await partial.listDefinitions()).length, 1);
  await assert.rejects(
    new ProfileToolServer(new Map([['p', server(undefined, true)]])).listDefinitions(),
    code('NOT_READY'),
  );
});

test(
  'a call and an approved call reach only the folders of their own profile (ADR 0019)',
  { skip },
  async () => {
    await withScratchDb(async (client, connectionString) => {
      await migrateUp(client, migrationsDir);
      const pool = new pg.Pool({ connectionString });
      try {
        await ensureDefaults(pool);
        const id = async (name: string) =>
          (await pool.query<{ id: string }>('SELECT id FROM profiles WHERE name = $1', [name]))
            .rows[0]?.id ?? '';
        const [p, w] = [await id('personal'), await id('work')];
        const [personal, work] = [server(), server()];
        const approvals = new PgApprovalRepository(pool);
        let actionClass: 'Read' | 'Launch' = 'Read';
        const catalog = new ToolCatalog(
          new PgToolRepository(pool),
          new CombinedToolServer([
            new ProfileToolServer(
              new Map([
                [p, personal],
                [w, work],
              ]),
            ),
          ]),
          {
            approvals,
            policies: () => ({ 'filesystem.read': { actionClass, structuredOnly: true } }),
          },
        );
        await catalog.sync();
        for (const t of await catalog.list()) await catalog.approve(t.id, t.pendingHash);
        const call = (path: string, profileId?: string) =>
          catalog.call('filesystem.read', { path }, signal, {
            tainted: false,
            preApproved: new Set(),
            ...(profileId === undefined ? {} : { profileId }),
          });

        await call('a', p);
        await call('b', w);
        assert.deepEqual([personal.calls, work.calls], [['a'], ['b']]);
        await assert.rejects(call('c'), code('POLICY_DENIED'), 'no profile, no folder');

        actionClass = 'Launch';
        const asked = await call('d', w);
        assert.ok(asked.kind === 'approval_required');
        await approvals.decide(asked.approval.id, 'approve');
        await catalog.runApproved(asked.approval.id, signal);
        assert.deepEqual([personal.calls, work.calls], [['a'], ['b', 'd']]);
      } finally {
        await pool.end();
      }
    });
  },
);
