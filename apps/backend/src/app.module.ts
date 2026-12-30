import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import type { Logger } from 'pino';
import { APP_CONFIG, LOGGER } from './common/tokens.js';
import type { AppConfig } from './common/config.js';
import { ConversationController } from './conversation/api/conversation.controller.js';
import { ActiveTurns, type TurnRunner } from './conversation/application/turn-runner.js';
import { ACTIVE_TURNS, TURN_RUNNER } from './conversation/tokens.js';
import { HealthController } from './health/api/health.controller.js';
import { READINESS_CHECKS, type ReadinessCheck } from './health/readiness.js';
import { AuthGuard } from './security/api/auth.guard.js';
import { ProblemFilter } from './security/api/problem.filter.js';
import { SessionController } from './security/api/session.controller.js';
import { SessionService } from './security/application/session.service.js';
import { LaunchTokenStore } from './security/domain/launch-token.js';
import type { OriginPolicy } from './security/domain/origin-policy.js';
import { SessionStore } from './security/domain/session-store.js';
import { ORIGIN_POLICY } from './security/tokens.js';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

export interface AppDeps {
  readonly runner: TurnRunner;
  /** Extra readiness checks (database, model runtime, ...). */
  readonly checks?: readonly ReadinessCheck[];
}

export function buildAppModule(config: AppConfig, logger: Logger, deps: AppDeps) {
  const bindingCheck: ReadinessCheck = {
    name: 'binding',
    run: () =>
      LOOPBACK.has(config.host)
        ? Promise.resolve()
        : Promise.reject(new Error('not bound to loopback')),
  };
  const policy: OriginPolicy = {
    hosts: new Set([
      `${config.host}:${String(config.port)}`,
      `localhost:${String(config.port)}`,
      `127.0.0.1:${String(config.port)}`,
    ]),
    origins: new Set(config.uiOrigins),
  };

  @Module({
    controllers: [HealthController, SessionController, ConversationController],
    providers: [
      { provide: APP_CONFIG, useValue: config },
      { provide: LOGGER, useValue: logger },
      { provide: READINESS_CHECKS, useValue: [bindingCheck, ...(deps.checks ?? [])] },
      { provide: TURN_RUNNER, useValue: deps.runner },
      { provide: ACTIVE_TURNS, useValue: new ActiveTurns() },
      { provide: ORIGIN_POLICY, useValue: policy },
      { provide: LaunchTokenStore, useValue: new LaunchTokenStore() },
      { provide: SessionStore, useValue: new SessionStore() },
      SessionService,
      { provide: APP_GUARD, useClass: AuthGuard },
      { provide: APP_FILTER, useClass: ProblemFilter },
    ],
  })
  class AppModule {}

  return AppModule;
}
