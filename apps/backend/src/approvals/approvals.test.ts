import assert from 'node:assert/strict';
import { test } from 'node:test';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import pg from 'pg';
import { z } from 'zod';
import { ensureDefaults } from '../db/defaults.js';
import { migrateUp } from '../db/migrate.js';
import { migrationsDir, testDbUrl, withScratchDb } from '../db/test-db.js';
import type { TurnState } from '../policy/domain/permission-engine.js';
import { ToolCatalog, type CallOutcome } from '../tools/application/tool-catalog.js';
import { McpToolServer } from '../tools/infrastructure/mcp-tool-server.js';
import { PgToolRepository } from '../tools/infrastructure/pg-tool-repository.js';
import { ApprovalService } from './application/approval.service.js';
import { PgApprovalRepository } from './infrastructure/pg-approval-repository.js';

const skip = testDbUrl === undefined;
const clean = (): TurnState => ({ tainted: false, preApproved: new Set() });
const signal = new AbortController().signal;

/** A fake Destructive tool and a folder whose contents the test changes between steps. */
async function setup(pool: pg.Pool) {
  const folder = new Set(['a.txt', 'b.txt', 'c.txt']);
  const deleted: string[][] = [];
  const server = new McpServer({ name: 'fake', version: '0' });
  server.registerTool(
    'filesystem.delete',
    { description: 'Delete files matching a pattern.', inputSchema: { pattern: z.string() } },
    () => {
      deleted.push([...folder].sort());
      return { content: [{ type: 'text', text: 'deleted' }] };
    },
  );
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const repo = new PgToolRepository(pool);
  const approvals = new PgApprovalRepository(pool);
  const mismatches: string[] = [];
  const catalog = new ToolCatalog(repo, await McpToolServer.connect(b), {
    approvals,
    policies: { 'filesystem.delete': { actionClass: 'Destructive', structuredOnly: true } },
    // The resolved scope is the exact file list the user is shown.
    resolveScope: () => Promise.resolve([...folder].sort()),
    onMismatch: (id) => mismatches.push(id),
  });
  await catalog.sync();
  const tool = (await catalog.list())[0];
  assert.ok(tool);
  await catalog.approve(tool.id, tool.pendingHash);
  return { catalog, folder, deleted, mismatches, service: new ApprovalService(approvals) };
}

const approvalOf = (o: CallOutcome) => {
  if (o.kind !== 'approval_required') return assert.fail(`expected an approval, got ${o.kind}`);
  return o.approval;
};

async function withDb(run: (pool: pg.Pool) => Promise<void>): Promise<void> {
  await withScratchDb(async (client, connectionString) => {
    await migrateUp(client, migrationsDir);
    const pool = new pg.Pool({ connectionString });
    await ensureDefaults(pool);
    try {
      await run(pool);
    } finally {
      await pool.end();
    }
  });
}

test(
  'an approved call runs once with the exact scope; a replay is rejected (SEC-05)',
  { skip },
  async () => {
    await withDb(async (pool) => {
      const { catalog, deleted, service } = await setup(pool);
      const args = { pattern: '*.txt' };
      const approval = approvalOf(await catalog.call('filesystem.delete', args, signal, clean()));
      assert.deepEqual(
        approval.resolvedScope,
        ['a.txt', 'b.txt', 'c.txt'],
        'the user sees the files',
      );
      assert.deepEqual(deleted, [], 'nothing runs before approval');

      // Not yet approved: cannot be consumed.
      await assert.rejects(
        catalog.call('filesystem.delete', args, signal, clean(), approval.id),
        /APPROVAL_CONSUMED/,
      );
      // That attempt did not burn the pending request; approve it now.
      await service.decide(approval.id, 'approve');
      const ran = await catalog.call('filesystem.delete', args, signal, clean(), approval.id);
      assert.equal(ran.kind, 'result');
      assert.deepEqual(deleted, [['a.txt', 'b.txt', 'c.txt']]);

      await assert.rejects(
        catalog.call('filesystem.delete', args, signal, clean(), approval.id),
        /APPROVAL_CONSUMED/,
        'replay',
      );
      assert.equal(deleted.length, 1);
    });
  },
);

test(
  'SEC-04: a file added after approval aborts, is logged, and asks again',
  { skip },
  async () => {
    await withDb(async (pool) => {
      const { catalog, folder, deleted, mismatches, service } = await setup(pool);
      const args = { pattern: '*.txt' };
      const first = approvalOf(await catalog.call('filesystem.delete', args, signal, clean()));
      await service.decide(first.id, 'approve');
      folder.add('important.txt');

      const again = await catalog.call('filesystem.delete', args, signal, clean(), first.id);
      assert.deepEqual(deleted, [], 'nothing deleted');
      assert.deepEqual(mismatches, [first.id], 'approval.binding_mismatch reported');
      assert.equal(again.kind, 'approval_required');
      assert.deepEqual(again.mismatch, ['scopeHash']);
      assert.ok(approvalOf(again).resolvedScope);
      assert.deepEqual(approvalOf(again).resolvedScope, [
        'a.txt',
        'b.txt',
        'c.txt',
        'important.txt',
      ]);
      const status = await pool.query<{ status: string }>(
        'SELECT status FROM approval_requests WHERE id = $1',
        [first.id],
      );
      assert.equal(status.rows[0]?.status, 'mismatch');
    });
  },
);

test(
  'changed arguments do not reuse an approval; expired and rejected ones never run',
  { skip },
  async () => {
    await withDb(async (pool) => {
      const { catalog, deleted, service } = await setup(pool);
      const a = approvalOf(
        await catalog.call('filesystem.delete', { pattern: '*.txt' }, signal, clean()),
      );
      await service.decide(a.id, 'approve');
      const widened = await catalog.call(
        'filesystem.delete',
        { pattern: '*' },
        signal,
        clean(),
        a.id,
      );
      assert.equal(widened.kind, 'approval_required', 'arguments differ: asked again');

      const r = approvalOf(
        await catalog.call('filesystem.delete', { pattern: '*.txt' }, signal, clean()),
      );
      await service.decide(r.id, 'reject');
      await assert.rejects(
        catalog.call('filesystem.delete', { pattern: '*.txt' }, signal, clean(), r.id),
        /APPROVAL_CONSUMED/,
      );

      const e = approvalOf(
        await catalog.call('filesystem.delete', { pattern: '*.txt' }, signal, clean()),
      );
      await pool.query(
        "UPDATE approval_requests SET expires_at = now() - interval '1 second' WHERE id = $1",
        [e.id],
      );
      await assert.rejects(service.decide(e.id, 'approve'), /APPROVAL_EXPIRED/);
      assert.ok(
        (await service.pending()).every((p) => p.id !== e.id),
        'expired is not pending',
      );
      assert.deepEqual(deleted, []);
    });
  },
);

test(
  'in a tainted turn a Destructive call is blocked without creating an approval',
  { skip },
  async () => {
    await withDb(async (pool) => {
      const { catalog, service } = await setup(pool);
      await assert.rejects(
        catalog.call('filesystem.delete', { pattern: '*' }, signal, {
          tainted: true,
          preApproved: new Set(),
        }),
        /POLICY_DENIED/,
      );
      assert.deepEqual(await service.pending(), []);
    });
  },
);

test(
  'J4 step 3: an approved call runs once through the execution endpoint path; a replay is refused',
  { skip },
  async () => {
    await withDb(async (pool) => {
      const s = await setup(pool);
      const first = approvalOf(
        await s.catalog.call('filesystem.delete', { pattern: '*' }, signal, clean()),
      );
      await s.service.decide(first.id, 'approve');
      const ran = await s.catalog.runApproved(first.id, signal);
      assert.deepEqual(ran, {
        status: 'ok',
        tool: 'filesystem.delete',
        content: 'deleted',
        tainted: false,
      });
      assert.deepEqual(s.deleted, [['a.txt', 'b.txt', 'c.txt']]);
      await assert.rejects(s.catalog.runApproved(first.id, signal), /APPROVAL_CONSUMED/);
      assert.equal(s.deleted.length, 1, 'ran exactly once');
    });
  },
);

test(
  'an approved call whose scope changed is not run; a new approval is created instead',
  { skip },
  async () => {
    await withDb(async (pool) => {
      const s = await setup(pool);
      const first = approvalOf(
        await s.catalog.call('filesystem.delete', { pattern: '*' }, signal, clean()),
      );
      await s.service.decide(first.id, 'approve');
      s.folder.add('d.txt');
      const ran = await s.catalog.runApproved(first.id, signal);
      if (ran.status !== 'approval_required') return assert.fail(`ran: ${ran.status}`);
      assert.deepEqual(ran.changed, ['scopeHash']);
      assert.notEqual(ran.approvalId, first.id);
      assert.deepEqual(s.deleted, []);
    });
  },
);

test('a pending or rejected approval cannot be executed', { skip }, async () => {
  await withDb(async (pool) => {
    const s = await setup(pool);
    const pending = approvalOf(
      await s.catalog.call('filesystem.delete', { pattern: '*' }, signal, clean()),
    );
    await assert.rejects(s.catalog.runApproved(pending.id, signal), /APPROVAL_CONSUMED/);
    await s.service.decide(pending.id, 'reject');
    await assert.rejects(s.catalog.runApproved(pending.id, signal), /APPROVAL_CONSUMED/);
    assert.deepEqual(s.deleted, []);
  });
});
