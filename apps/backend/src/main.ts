import 'reflect-metadata';
import pg from 'pg';
import { ModelGateway } from './ai/application/model-gateway.js';
import { loadProviders } from './ai/infrastructure/pg-provider-loader.js';
import { ollamaAdapter } from './ai/infrastructure/ollama.adapter.js';
import { createApp } from './bootstrap.js';
import { loadConfig } from './common/config.js';
import { createLogger } from './common/logger.js';
import { TurnOrchestrator } from './conversation/application/turn-orchestrator.js';
import { PgTurnRepository } from './conversation/infrastructure/pg-turn-repository.js';
import { LaunchTokenStore } from './security/domain/launch-token.js';

const config = loadConfig();
const logger = createLogger(config.logLevel);

const pool = new pg.Pool({ connectionString: config.databaseUrl });
const repo = new PgTurnRepository(pool);
const interrupted = await repo.markInterrupted();
if (interrupted > 0) logger.warn({ interrupted }, 'turns left running by a crash were interrupted');

const gateway = new ModelGateway({ ollama: ollamaAdapter });
for (const provider of await loadProviders(pool)) gateway.register(provider);

const app = await createApp(config, logger, {
  runner: new TurnOrchestrator(repo, gateway, logger),
  checks: [{ name: 'database', run: () => pool.query('SELECT 1').then(() => undefined) }],
});
await app.listen(config.port, config.host);
logger.info({ host: config.host, port: config.port }, 'backend listening');

// The launch token goes to the terminal only, never to the logs (it is a credential).
process.stdout.write(
  `Launch token (valid 5 minutes, single use): ${app.get(LaunchTokenStore).issue()}\n`,
);
