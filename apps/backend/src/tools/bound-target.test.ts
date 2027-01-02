import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { ApprovalService } from '../approvals/application/approval.service.js';
import { PgApprovalRepository } from '../approvals/infrastructure/pg-approval-repository.js';
import { ApiError } from '../common/api-error.js';
import { ensureDefaults } from '../db/defaults.js';
import { migrateUp } from '../db/migrate.js';
import { migrationsDir, testDbUrl, withScratchDb } from '../db/test-db.js';
import { PackManifest, policiesOf } from '../packs/domain/pack.js';
import { SHIPPED_PACKS } from '../packs/shipped.js';
import { decide } from '../policy/domain/permission-engine.js';
import { CombinedToolServer } from './application/combined-tool-server.js';
import { ProfileToolServer } from './application/profile-tool-server.js';
import { ToolCatalog, type ToolCallMeta, type ToolServer } from './application/tool-catalog.js';
import { PgToolRepository } from './infrastructure/pg-tool-repository.js';

const skip = testDbUrl === undefined;
const signal = new AbortController().signal;
const WRITE = 'filesystem.write';

const shipped = policiesOf(
  SHIPPED_PACKS.map((p) => ({
    manifest: PackManifest.parse(p),
    enabled: true,
    preApproved: true,
  })),
);

test('a file write asks every time: clean, tainted or with the pack pre-approved', () => {
  assert.equal(shipped[WRITE]?.boundTarget, true);
  for (const tainted of [false, true]) {
    for (const preApproved of [new Set<string>(), new Set([WRITE])]) {
      assert.equal(decide(WRITE, {}, { tainted, preApproved }, shipped).kind, 'ask');
    }
  }
});

/** A device whose file the test changes between the approval and the run. */
function device() {
  const state: { sha: string | null; refuse: boolean; blind: boolean } = {
    sha: null,
    refuse: false,
    blind: false,
  };
  const seen: (ToolCallMeta | undefined)[] = [];
  const server: ToolServer = {
    listDefinitions: async () => [{ name: WRITE, inputSchema: { type: 'object' } }],
    call: async (_name, args, _signal, _profile, meta) => {
      seen.push(meta);
      if (state.refuse) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'Hidden files are not written.' }],
        };
      }
      if (meta?.['mell/target'] === true) {
        return state.blind
          ? { content: [] }
          : {
              content: [],
              structuredContent: { path: `/h/${String(args['path'])}`, sha256: state.sha },
            };
      }
      return { content: [{ type: 'text', text: 'written' }] };
    },
  };
  const written = () => seen.filter((m) => m?.['mell/target'] !== true);
  return { state, server, written };
}

async function withCatalog(
  run: (ctx: {
    d: ReturnType<typeof device>;
    catalog: ToolCatalog;
    approvals: ApprovalService;
    call: () => ReturnType<ToolCatalog['call']>;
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
      const d = device();
      const repo = new PgApprovalRepository(pool);
      // Wired as in main.ts, so the metadata has to come through both wrappers.
      const catalog = new ToolCatalog(
        new PgToolRepository(pool),
        new CombinedToolServer([new ProfileToolServer(new Map([[profileId, d.server]]))]),
        { approvals: repo, policies: shipped },
      );
      await catalog.sync();
      for (const t of await catalog.list()) await catalog.approve(t.id, t.pendingHash);
      const call = () =>
        catalog.call(WRITE, { path: 'a.md', content: 'x' }, signal, {
          tainted: false,
          preApproved: new Set([WRITE]),
          profileId,
        });
      await run({ d, catalog, approvals: new ApprovalService(repo), call });
    } finally {
      await pool.end();
    }
  });
}

test(
  'the user approves the target the device named, and the write carries exactly that',
  { skip },
  async () => {
    await withCatalog(async ({ d, catalog, approvals, call }) => {
      const asked = await call();
      assert.ok(asked.kind === 'approval_required');
      assert.deepEqual(asked.approval.resolvedScope, { path: '/h/a.md', sha256: null });
      assert.deepEqual(d.written(), [], 'nothing written before the approval');
      await approvals.decide(asked.approval.id, 'approve');
      const ran = await catalog.runApproved(asked.approval.id, signal);
      assert.deepEqual(ran, { status: 'ok', tool: WRITE, content: 'written', tainted: false });
      assert.deepEqual(d.written(), [{ 'mell/approved': { path: '/h/a.md', sha256: null } }]);
      await assert.rejects(catalog.runApproved(asked.approval.id, signal), /APPROVAL_CONSUMED/);
    });
  },
);

test(
  'SEC-04: a file that changed after the approval is not written; the user is asked again',
  { skip },
  async () => {
    await withCatalog(async ({ d, catalog, approvals, call }) => {
      const asked = await call();
      assert.ok(asked.kind === 'approval_required');
      await approvals.decide(asked.approval.id, 'approve');
      d.state.sha = 'changed';
      const ran = await catalog.runApproved(asked.approval.id, signal);
      assert.ok(ran.status === 'approval_required');
      assert.deepEqual(ran.changed, ['scopeHash']);
      assert.deepEqual(d.written(), []);
    });
  },
);

test('a refused or unknown target never becomes an approval', { skip }, async () => {
  await withCatalog(async ({ d, approvals, call }) => {
    d.state.refuse = true;
    assert.equal((await call()).kind, 'result', 'the model hears why');
    d.state.refuse = false;
    d.state.blind = true;
    await assert.rejects(
      call(),
      (e: unknown) => e instanceof ApiError && e.code === 'POLICY_DENIED',
    );
    assert.deepEqual(await approvals.pending(), []);
    assert.deepEqual(d.written(), []);
  });
});
