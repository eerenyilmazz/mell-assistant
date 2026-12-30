import 'reflect-metadata';
import { createApp } from './bootstrap.js';
import { loadConfig } from './common/config.js';
import { createLogger } from './common/logger.js';
import { LaunchTokenStore } from './security/domain/launch-token.js';

const config = loadConfig();
const logger = createLogger(config.logLevel);
const app = await createApp(config, logger);
await app.listen(config.port, config.host);
logger.info({ host: config.host, port: config.port }, 'backend listening');

// The launch token goes to the terminal only, never to the logs (it is a credential).
process.stdout.write(
  `Launch token (valid 5 minutes, single use): ${app.get(LaunchTokenStore).issue()}\n`,
);
