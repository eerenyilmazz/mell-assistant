import 'reflect-metadata';
import { createApp } from './bootstrap.js';
import { loadConfig } from './common/config.js';
import { createLogger } from './common/logger.js';

const config = loadConfig();
const logger = createLogger(config.logLevel);
const app = await createApp(config, logger);
await app.listen(config.port, config.host);
logger.info({ host: config.host, port: config.port }, 'backend listening');
