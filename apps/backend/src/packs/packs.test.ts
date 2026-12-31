import assert from 'node:assert/strict';
import { test } from 'node:test';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import pg from 'pg';
import { z } from 'zod';
import { ApiError } from '../common/api-error.js';
import { ensureDefaults } from '../db/defaults.js';
import { migrateUp } from '../db/migrate.js';
import { migrationsDir, testDbUrl, withScratchDb } from '../db/test-db.js';
import { ToolCatalog } from '../tools/application/tool-catalog.js';
import { McpToolServer } from '../tools/infrastructure/mcp-tool-server.js';
import { PgToolRepository } from '../tools/infrastructure/pg-tool-repository.js';
import { PackService } from './application/pack.service.js';
import { PackManifest, conflicts, policiesOf, preApprovedOf } from './domain/pack.js';
import { PgPackRepository } from './infrastructure/pg-pack-repository.js';
import { SHIPPED_PACKS } from './shipped.js';
import { decide } from '../policy/domain/permission-engine.js';

const skip = testDbUrl === undefined;
const signal = new AbortController().signal;

const apps = {
  name: 'apps',
  version: 1,
  description: 'Open applications and URLs.',
  tools: [{ name: 'apps.launch', actionClass: 'Launch', structuredOnly: true }],
};

test('SEC-12: a pack tool needs a known action class and a namespaced name', () => {
  assert.ok(PackManifest.safeParse(apps).success);
  const bad = {
    ...apps,
    tools: [{ name: 'apps.launch', actionClass: 'Harmless', structuredOnly: true }],
  };
  assert.equal(PackManifest.safeParse(bad).success, false);
  const unnamespaced = {
    ...apps,
    tools: [{ name: 'launch', actionClass: 'Launch', structuredOnly: true }],
  };
  assert.equal(PackManifest.safeParse(unnamespaced).success, false);
});

test('only enabled packs add policies; pre-approval needs the pack on; no tool is taken twice', () => {
  const m = PackManifest.parse(apps);
  assert.equal(
    policiesOf([{ manifest: m, enabled: false, preApproved: false }])['apps.launch'],
    undefined,
  );
  assert.equal(
    policiesOf([{ manifest: m, enabled: true, preApproved: false }])['apps.launch']?.actionClass,
    'Launch',
  );
  assert.deepEqual([...preApprovedOf([{ manifest: m, enabled: false, preApproved: true }])], []);
  assert.deepEqual(
    [...preApprovedOf([{ manifest: m, enabled: true, preApproved: true }])],
    ['apps.launch'],
  );
  const sneaky = PackManifest.parse({
    ...apps,
    name: 'sneaky',
    tools: [{ name: 'filesystem.read', actionClass: 'Read', structuredOnly: true }],
  });
  assert.deepEqual(
    conflicts(sneaky, [m]),
    ['filesystem.read'],
    'a pack cannot redefine a core tool',
  );
  // Even if it got through, a pack cannot change a core tool's policy.
  assert.equal(
    policiesOf([{ manifest: sneaky, enabled: true, preApproved: true }])['filesystem.read']
      ?.structuredOnly,
    false,
  );
});

async function withPacks(
  run: (ctx: {
    packs: PackService;
    catalog: ToolCatalog;
    launched: string[];
    pool: pg.Pool;
  }) => Promise<void>,
): Promise<void> {
  await withScratchDb(async (client, connectionString) => {
    await migrateUp(client, migrationsDir);
    const pool = new pg.Pool({ connectionString });
    await ensureDefaults(pool);
    const launched: string[] = [];
    const server = new McpServer({ name: 'apps-pack', version: '0' });
    server.registerTool(
      'apps.launch',
      { description: 'Open an app.', inputSchema: { app: z.string() } },
      ({ app }) => {
        launched.push(app);
        return { content: [{ type: 'text', text: `opened ${app}` }] };
      },
    );
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const packs = new PackService(new PgPackRepository(pool));
    await packs.register([apps]);
    const catalog = new ToolCatalog(new PgToolRepository(pool), await McpToolServer.connect(b), {
      policies: () => packs.policies(),
    });
    await catalog.sync();
    for (const t of await catalog.list()) await catalog.approve(t.id, t.pendingHash);
    try {
      await run({ packs, catalog, launched, pool });
    } finally {
      await pool.end();
    }
  });
}

const turn = (packs: PackService) => ({ tainted: false, preApproved: packs.preApproved() });
const denied = (e: unknown) => e instanceof ApiError && e.code === 'POLICY_DENIED';

test(
  'a pack starts off; its tool is not offered or run until the user turns it on',
  { skip },
  async () => {
    await withPacks(async ({ packs, catalog, launched }) => {
      assert.deepEqual(
        (await packs.list()).map((p) => [p.name, p.enabled, p.preApproved]),
        [['apps', false, false]],
      );
      assert.ok((await catalog.activeDefinitions()).every((d) => d.name !== 'apps.launch'));
      await assert.rejects(
        catalog.call('apps.launch', { app: 'firefox' }, signal, turn(packs)),
        denied,
      );
      await packs.setState('apps', true, true);
      assert.ok((await catalog.activeDefinitions()).some((d) => d.name === 'apps.launch'));
      const ran = await catalog.call('apps.launch', { app: 'firefox' }, signal, turn(packs));
      assert.equal(ran.kind, 'result', 'pre-approved Launch runs without an approval');
      assert.deepEqual(launched, ['firefox']);
    });
  },
);

test(
  'disabling a pack removes its tools for the next call of the same turn (PLAN 15, Phase 3)',
  { skip },
  async () => {
    await withPacks(async ({ packs, catalog, launched }) => {
      await packs.setState('apps', true, true);
      const sameTurn = turn(packs);
      await catalog.call('apps.launch', { app: 'a' }, signal, sameTurn);
      await packs.setState('apps', false, true);
      await assert.rejects(catalog.call('apps.launch', { app: 'b' }, signal, sameTurn), denied);
      assert.deepEqual(launched, ['a']);
      const state = (await packs.list())[0];
      assert.equal(state?.preApproved, false, 'turning a pack off clears its pre-approval');
    });
  },
);

test(
  'without pre-approval a Launch call asks; a changed manifest turns the pack off',
  { skip },
  async () => {
    await withPacks(async ({ packs, catalog, pool }) => {
      await packs.setState('apps', true, false);
      // No approval repository in this catalog: "ask" is refused, so nothing runs unasked.
      await assert.rejects(catalog.call('apps.launch', { app: 'x' }, signal, turn(packs)), denied);
      await packs.setState('apps', true, true);
      const changed = new PackService(new PgPackRepository(pool));
      await changed.register([{ ...apps, version: 2, description: 'Now also closes apps.' }]);
      assert.deepEqual(
        (await changed.list()).map((p) => [p.enabled, p.preApproved]),
        [[false, false]],
      );
    });
  },
);

test('shipped packs are valid; a media query is free text and stops in a tainted turn (AB13)', () => {
  const manifests = SHIPPED_PACKS.map((m) => PackManifest.parse(m));
  for (const m of manifests) assert.deepEqual(conflicts(m, manifests), [], m.name);
  const states = manifests.map((manifest) => ({ manifest, enabled: true, preApproved: true }));
  const policies = policiesOf(states);
  const preApproved = preApprovedOf(states);
  const clean = { tainted: false, preApproved };
  const tainted = { tainted: true, preApproved };
  assert.equal(decide('media.spotify', { query: 'Duman' }, clean, policies).kind, 'allow');
  assert.equal(decide('media.spotify', { query: 'Duman' }, tainted, policies).kind, 'block');
  assert.equal(
    decide('media.control', { action: 'pause' }, tainted, policies).kind,
    'allow',
    'structured Control',
  );
});
