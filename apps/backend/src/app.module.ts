import { Module } from '@nestjs/common';
import type { Logger } from 'pino';
import { APP_CONFIG, LOGGER } from './common/tokens.js';
import type { AppConfig } from './common/config.js';
import { HealthController } from './health/api/health.controller.js';
import { READINESS_CHECKS, type ReadinessCheck } from './health/readiness.js';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

export function buildAppModule(config: AppConfig, logger: Logger) {
  const bindingCheck: ReadinessCheck = {
    name: 'binding',
    run: () =>
      LOOPBACK.has(config.host)
        ? Promise.resolve()
        : Promise.reject(new Error('not bound to loopback')),
  };

  @Module({
    controllers: [HealthController],
    providers: [
      { provide: APP_CONFIG, useValue: config },
      { provide: LOGGER, useValue: logger },
      { provide: READINESS_CHECKS, useValue: [bindingCheck] },
    ],
  })
  class AppModule {}

  return AppModule;
}
