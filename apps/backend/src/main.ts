import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ModelGateway } from './ai/application/model-gateway.js';
import { loadProviders } from './ai/infrastructure/pg-provider-loader.js';
import { anthropicAdapter } from './ai/infrastructure/anthropic.adapter.js';
import { ollamaAdapter } from './ai/infrastructure/ollama.adapter.js';
import { openaiCompatibleAdapter } from './ai/infrastructure/openai-compatible.adapter.js';
import type { ToolServer } from './tools/application/tool-catalog.js';
import { CatalogService } from './catalog/application/catalog.service.js';
import { PgCatalogRepository } from './catalog/infrastructure/pg-catalog-repository.js';
import { MemoryService } from './memory/application/memory.service.js';
import { MemoryLearner } from './memory/application/memory-learner.js';
import { turnMemory } from './memory/application/turn-memory.js';
import { PgVectorIndex } from './memory/infrastructure/pg-vector-index.js';
import { ollamaEmbedder } from './ai/infrastructure/ollama-embedder.js';
import { turnTools } from './tools/application/turn-tools.js';
import { PackService } from './packs/application/pack.service.js';
import { UpdatePreflight } from './updates/application/update-preflight.js';
import { shellSnapshot } from './updates/infrastructure/shell-snapshot.js';
import { VoiceService } from './voice/application/voice.service.js';
import { HttpVoiceClient } from './voice/infrastructure/http-voice-client.js';
import { SHIPPED_PACKS } from './packs/shipped.js';
import { PgPackRepository } from './packs/infrastructure/pg-pack-repository.js';
import { PgSpendGuard } from './catalog/infrastructure/pg-spend-guard.js';
import { PgMemoryRepository } from './memory/infrastructure/pg-memory-repository.js';
import { ToolCatalog } from './tools/application/tool-catalog.js';
import { McpToolServer } from './tools/infrastructure/mcp-tool-server.js';
import { SupervisedToolServer } from './tools/application/supervised-tool-server.js';
import { CombinedToolServer } from './tools/application/combined-tool-server.js';
import { ProfileToolServer } from './tools/application/profile-tool-server.js';
import { foldersByProfile } from './tools/domain/profile-folders.js';
import { browsersByProfile } from './tools/domain/profile-browsers.js';
import { realPath } from './tools/infrastructure/real-path.js';
import { PgToolRepository } from './tools/infrastructure/pg-tool-repository.js';
import { ApprovalService } from './approvals/application/approval.service.js';
import { PgApprovalRepository } from './approvals/infrastructure/pg-approval-repository.js';
import { PgActivityLog } from './activity/infrastructure/pg-activity-log.js';
import { createApp } from './bootstrap.js';
import { loadConfig } from './common/config.js';
import { createLogger } from './common/logger.js';
import { TurnOrchestrator } from './conversation/application/turn-orchestrator.js';
import { ConversationService } from './conversation/application/conversation.service.js';
import { PgConversationRepository } from './conversation/infrastructure/pg-conversation-repository.js';
import { ensureDefaults } from './db/defaults.js';
import { PgTurnRepository } from './conversation/infrastructure/pg-turn-repository.js';
import { LaunchTokenStore } from './security/domain/launch-token.js';
import { serveUi } from './common/ui-static.js';
import { schemaStatus, startupProblem } from './db/migrate.js';
import { checkSecretStore } from './secrets/domain/secret-store.js';
import { SecretToolStore } from './secrets/infrastructure/secret-tool.store.js';

const config = loadConfig();
const logger = createLogger(config.logLevel);

const pool = new pg.Pool({ connectionString: config.databaseUrl });
// ADR 0027: never run against a newer schema (downgrade) or with migrations still pending.
const problem = startupProblem(
  await schemaStatus(pool, fileURLToPath(new URL('../migrations', import.meta.url))),
);
if (problem !== null) {
  process.stderr.write(`${problem}\n`);
  await pool.end();
  process.exit(1);
}
await ensureDefaults(pool, config.ollamaUrl);
const repo = new PgTurnRepository(pool);
const interrupted = await repo.markInterrupted();
if (interrupted > 0) logger.warn({ interrupted }, 'turns left running by a crash were interrupted');

const secretStore = new SecretToolStore();
const openaiCompatible = openaiCompatibleAdapter(secretStore);
// Every adapter kind of PLAN 7.6; a provider is configuration (a row in ai_providers), not code.
const gateway = new ModelGateway({
  ollama: ollamaAdapter,
  anthropic: anthropicAdapter(secretStore),
  openai: openaiCompatible,
  google: openaiCompatible,
  'openai-compatible': openaiCompatible,
});
// Degraded mode (docs/operations/secrets.md 1): without the secret store only local models run.
const secretsMode = await checkSecretStore(secretStore);
if (secretsMode === 'degraded') {
  logger.warn({ errorCode: 'SECRETS_DEGRADED' }, 'secret store unavailable: local models only');
}
for (const provider of await loadProviders(pool)) {
  if (secretsMode === 'normal' || provider.dataTier === 'local') gateway.register(provider);
}

// The MCP servers are optional: without MELL_DEVICE_MCP and MELL_BROWSER_MCP no tool is offered.
// Each is supervised: a crash shows "restarting" and the server is restarted with backoff, its
// definitions pinned again before any call (PLAN 15, Phase 3).
let resync: () => Promise<void> = () => Promise.resolve();
const pick = (...names: string[]): Record<string, string> =>
  Object.fromEntries(
    names.flatMap((n) => {
      const v = process.env[n];
      return v === undefined ? [] : [[n, v]];
    }),
  );
const supervised = (label: string, script: string, env: Record<string, string>) =>
  new SupervisedToolServer(() => McpToolServer.spawn(script, env), {
    onUp: () => resync(),
    onStateChange: (s) => {
      logger.warn({ server: label, state: s.state, restarts: s.restarts }, 'tool server state');
    },
  });
const servers: SupervisedToolServer[] = [];
const offering: ToolServer[] = [];
// ADR 0019: one server process per profile, each started with that profile's settings only, so a
// `work` call cannot reach a `personal` folder, site list or signed-in session whatever it asks.
const profiles = (
  await pool.query<{ id: string; name: string }>('SELECT id, name FROM profiles ORDER BY name')
).rows;
const perProfile = (
  label: string,
  script: string,
  envs: ReadonlyMap<string, Record<string, string>>,
): ToolServer => {
  const byProfile = new Map<string, ToolServer>();
  for (const { id, name } of profiles) {
    const env = envs.get(name);
    if (env === undefined) continue; // No settings: its calls are refused.
    const server = supervised(`${label}:${name}`, script, env);
    servers.push(server);
    byProfile.set(id, server);
  }
  return new ProfileToolServer(byProfile);
};
const deviceScript = process.env['MELL_DEVICE_MCP'];
if (deviceScript !== undefined) {
  const folders = [...foldersByProfile(process.env, realPath)];
  offering.push(
    perProfile(
      'device',
      deviceScript,
      new Map(folders.map(([name, f]) => [name, { MELL_FS_ROOTS: f.join(delimiter) }])),
    ),
  );
}
// ADR 0015: Mell's own Chromium profiles; the display variables let their windows show.
const browserScript = process.env['MELL_BROWSER_MCP'];
if (browserScript !== undefined) {
  const shared = pick(
    'MELL_BROWSER_HEADLESS',
    'PLAYWRIGHT_BROWSERS_PATH',
    'DISPLAY',
    'WAYLAND_DISPLAY',
    'XDG_RUNTIME_DIR',
  );
  const baseDir = join(homedir(), '.local', 'share', 'mell', 'browser');
  const browsers = [...browsersByProfile(process.env, baseDir, realPath)];
  offering.push(
    perProfile(
      'browser',
      browserScript,
      new Map(
        browsers.map(([name, b]) => [
          name,
          { ...shared, MELL_BROWSER_SITES: b.sites, MELL_BROWSER_PROFILE_DIR: b.dir },
        ]),
      ),
    ),
  );
}
const toolServer = offering.length === 0 ? undefined : new CombinedToolServer(offering);
const activity = new PgActivityLog(pool);
const approvalRepo = new PgApprovalRepository(pool);
// Capability packs (PLAN 6.3): manifests ship with Mell; the user turns them on.
const packs = new PackService(new PgPackRepository(pool), activity);
await packs.register(SHIPPED_PACKS);
const tools = new ToolCatalog(new PgToolRepository(pool), toolServer, {
  policies: (profileId) => packs.policies(profileId),
  approvals: approvalRepo,
  activity,
  onMismatch: (approvalId, fields) => {
    logger.warn(
      { approvalId, fields, errorCode: 'APPROVAL_BINDING_MISMATCH' },
      'approval.binding_mismatch',
    );
  },
});
resync = () => tools.sync();
if (servers.length === 0) await tools.sync();
else for (const s of servers) await s.start();

// Vector retrieval with a local embedding model (spike S4); entries written while it was down are
// indexed in the background at start. Without it, retrieval is full-text only.
const vectorIndex =
  config.embedModel === null
    ? undefined
    : new PgVectorIndex(pool, ollamaEmbedder(config.ollamaUrl, config.embedModel));
if (vectorIndex !== undefined) {
  void vectorIndex
    .backfill()
    .then((n) => {
      if (n > 0) logger.info({ indexed: n }, 'memory embeddings backfilled');
    })
    .catch(() => {
      logger.warn({ errorCode: 'EMBEDDINGS_UNAVAILABLE' }, 'embedding model unavailable');
    });
}
const memory = new MemoryService(new PgMemoryRepository(pool), vectorIndex, activity);
// Assisted memory (P4-10) reads messages with a local model only, whatever model the chat uses.
const learner =
  config.memoryModel === null
    ? undefined
    : new MemoryLearner(
        {
          name: config.memoryModel,
          port: ollamaAdapter({
            id: 'memory',
            adapter: 'ollama',
            baseUrl: config.ollamaUrl,
            costTier: 'free',
            dataTier: 'local',
            workAllowed: true,
            enabled: true,
          }),
        },
        memory,
        logger,
      );
const app = await createApp(config, logger, {
  runner: new TurnOrchestrator(
    repo,
    gateway,
    logger,
    {},
    turnMemory(memory),
    turnTools(tools, (profileId) => packs.preApproved(profileId)),
    new PgSpendGuard(pool),
    learner,
  ),
  conversations: new ConversationService(new PgConversationRepository(pool)),
  tools,
  approvals: new ApprovalService(approvalRepo, activity),
  packs,
  // An update first takes the nightly backup job's snapshot (ADR 0027); without backups set up,
  // MELL_BACKUP_SCRIPT is unset and every update is refused.
  updates: new UpdatePreflight(
    process.env['MELL_BACKUP_SCRIPT'] === undefined
      ? undefined
      : shellSnapshot(
          process.env['MELL_BACKUP_SCRIPT'],
          process.env['MELL_BACKUP_ENV'] ?? join(homedir(), '.config', 'mell', 'backup.env'),
        ),
  ),
  voice: new VoiceService(
    config.voice === null
      ? undefined
      : new HttpVoiceClient(config.voice.url, readFileSync(config.voice.tokenFile, 'utf8').trim()),
    // Names Mell knows bias recognition (spike S10): memory scopes (projects) and Mell itself.
    async () => [
      'Mell',
      ...(
        await pool.query<{ name: string }>(
          'SELECT DISTINCT name FROM memory_scopes ORDER BY name LIMIT 150',
        )
      ).rows.map((r) => r.name),
    ],
    activity,
  ),
  activity,
  memory,
  catalog: new CatalogService(
    new PgCatalogRepository(pool),
    (p) => {
      // A cloud provider runs only while the secret store works (degraded mode: local only).
      if (secretsMode === 'normal' || p.dataTier === 'local') gateway.register(p);
    },
    secretsMode === 'normal' ? secretStore : undefined,
  ),
  secretsMode,
  checks: [{ name: 'database', run: () => pool.query('SELECT 1').then(() => undefined) }],
});
if (config.uiDir !== null) {
  const port = String(config.port);
  await serveUi(
    app.getHttpAdapter().getInstance(),
    config.uiDir,
    new Set([`${config.host}:${port}`, `127.0.0.1:${port}`, `localhost:${port}`]),
  );
}
await app.listen(config.port, config.host);
logger.info({ host: config.host, port: config.port }, 'backend listening');

// The launch token goes to the terminal only, never to the logs (it is a credential).
process.stdout.write(
  `Launch token (valid 5 minutes, single use): ${app.get(LaunchTokenStore).issue()}\n`,
);
