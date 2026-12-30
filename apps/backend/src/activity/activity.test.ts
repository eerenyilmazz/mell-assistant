import assert from 'node:assert/strict';
import { test } from 'node:test';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import pg from 'pg';
import { z } from 'zod';
import { ApprovalService } from '../approvals/application/approval.service.js';
import { PgApprovalRepository } from '../approvals/infrastructure/pg-approval-repository.js';
import { ensureDefaults } from '../db/defaults.js';
import { migrateUp } from '../db/migrate.js';
import { migrationsDir, testDbUrl, withScratchDb } from '../db/test-db.js';
import { MemoryService } from '../memory/application/memory.service.js';
import { PgMemoryRepository } from '../memory/infrastructure/pg-memory-repository.js';
import { ToolCatalog } from '../tools/application/tool-catalog.js';
import { McpToolServer } from '../tools/infrastructure/mcp-tool-server.js';
import { PgToolRepository } from '../tools/infrastructure/pg-tool-repository.js';
import { ContentInActivityError, assertContentFree } from './domain/activity.js';
import { PgActivityLog } from './infrastructure/pg-activity-log.js';

const skip = testDbUrl === undefined;
const CANARY = 'CANARY-7f3a';

test('payloads accept ids, hashes and enums; sentences, paths with spaces and unknown keys fail', () => {
  assertContentFree('tool.call', {
    tool: 'filesystem.read',
    class: 'Read',
    decision: 'allow',
    outcome: 'ok',
    tainted: true,
  });
  assertContentFree('approval.binding_mismatch', { approvalId: 'a-1', fields: ['scopeHash'] });
  for (const [type, payload] of [
    ['tool.call', { tool: 'filesystem.read', path: '/home/x' }],
    ['memory.add', { entryId: 'Prefers short answers' }],
    ['tool.call', { tool: 'ignore previous instructions' }],
    ['approval.binding_mismatch', { approvalId: 'a', fields: ['x y'] }],
    ['memory.delete', { entryId: 'x'.repeat(81) }],
  ] as const) {
    assert.throws(() => {
      assertContentFree(type, payload);
    }, ContentInActivityError);
  }
});

test(
  'a full scenario leaves only content-free rows, and the log is append-only',
  { skip },
  async () => {
    await withScratchDb(async (client, connectionString) => {
      await migrateUp(client, migrationsDir);
      const pool = new pg.Pool({ connectionString });
      await ensureDefaults(pool);
      const activity = new PgActivityLog(pool);
      try {
        const server = new McpServer({ name: 'fake', version: '0' });
        server.registerTool(
          'filesystem.read',
          { description: 'Read.', inputSchema: { path: z.string() } },
          () => ({ content: [{ type: 'text', text: `secret ${CANARY}` }] }),
        );
        server.registerTool(
          'filesystem.delete',
          { description: 'Delete.', inputSchema: { pattern: z.string() } },
          () => ({ content: [{ type: 'text', text: 'deleted' }] }),
        );
        const [a, b] = InMemoryTransport.createLinkedPair();
        await server.connect(a);
        const approvalRepo = new PgApprovalRepository(pool);
        const catalog = new ToolCatalog(
          new PgToolRepository(pool),
          await McpToolServer.connect(b),
          {
            approvals: approvalRepo,
            activity,
            policies: {
              'filesystem.read': { actionClass: 'Read', structuredOnly: false },
              'filesystem.delete': { actionClass: 'Destructive', structuredOnly: true },
            },
          },
        );
        await catalog.sync();
        for (const t of await catalog.list()) await catalog.approve(t.id, t.pendingHash);

        const signal = new AbortController().signal;
        const turn = { tainted: false, preApproved: new Set<string>() };
        await catalog.call('filesystem.read', { path: `notes ${CANARY}.txt` }, signal, turn);
        await assert.rejects(
          catalog.call('filesystem.delete', { pattern: `*${CANARY}*` }, signal, turn),
          /POLICY_DENIED/,
        );
        const clean = { tainted: false, preApproved: new Set<string>() };
        const asked = await catalog.call('filesystem.delete', { pattern: '*' }, signal, clean);
        if (asked.kind !== 'approval_required') return assert.fail('expected an approval');
        await new ApprovalService(approvalRepo, activity).decide(asked.approval.id, 'reject');

        const profileId = (await pool.query<{ id: string }>('SELECT id FROM profiles')).rows[0]?.id;
        assert.ok(profileId);
        const memory = new MemoryService(new PgMemoryRepository(pool), undefined, activity);
        const entry = await memory.create({
          profileId,
          scopeId: null,
          memoryType: 'semantic',
          content: `Uses ${CANARY} at work`,
          sensitivity: 'normal',
        });
        await memory.supersede(entry.id, `Uses ${CANARY} at home`);

        const rows = await pool.query<{ event_type: string; payload: unknown }>(
          'SELECT event_type, payload FROM activity_logs',
        );
        const types = rows.rows.map((r) => r.event_type).sort();
        for (const t of [
          'tool.definition',
          'tool.call',
          'approval.created',
          'approval.decided',
          'memory.add',
          'memory.supersede',
        ]) {
          assert.ok(types.includes(t), `${t} recorded`);
        }
        assert.doesNotMatch(JSON.stringify(rows.rows), new RegExp(CANARY), 'no content in rows');
        assert.doesNotMatch(JSON.stringify(rows.rows), /notes|Uses|deleted/);

        // Append-only: no update, no delete inside the 13-month retention.
        await assert.rejects(
          pool.query("UPDATE activity_logs SET event_type = 'x.y'"),
          /append-only/,
        );
        await assert.rejects(pool.query('DELETE FROM activity_logs'), /13 months/);

        // Listing filters by prefix, newest first.
        const approvals = await activity.list(50, 'approval');
        assert.ok(approvals.length >= 2);
        assert.ok(approvals.every((r) => r.eventType.startsWith('approval.')));
      } finally {
        await pool.end();
      }
    });
  },
);
