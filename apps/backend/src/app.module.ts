import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import type { Logger } from 'pino';
import { APP_CONFIG, LOGGER } from './common/tokens.js';
import type { AppConfig } from './common/config.js';
import { CatalogController } from './catalog/api/catalog.controller.js';
import type { CatalogApi } from './catalog/application/catalog.service.js';
import { CATALOG } from './catalog/tokens.js';
import { ConversationsController } from './conversation/api/conversations.controller.js';
import type { ConversationApi } from './conversation/application/conversation.service.js';
import { ConversationController } from './conversation/api/conversation.controller.js';
import { ActiveTurns, type TurnRunner } from './conversation/application/turn-runner.js';
import { ACTIVE_TURNS, CONVERSATIONS, TURN_RUNNER } from './conversation/tokens.js';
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
import { MemoryController } from './memory/api/memory.controller.js';
import type { MemoryApi } from './memory/application/memory.service.js';
import { MEMORY } from './memory/tokens.js';
import { ApprovedCallController } from './tools/api/approved-call.controller.js';
import { ToolsController } from './tools/api/tools.controller.js';
import type { ToolsApi } from './tools/application/tool-catalog.js';
import { TOOLS } from './tools/tokens.js';
import { PacksController } from './packs/api/packs.controller.js';
import type { PacksApi } from './packs/application/pack.service.js';
import { PACKS } from './packs/tokens.js';
import { UpdatesController } from './updates/api/updates.controller.js';
import type { UpdatesApi } from './updates/application/update-preflight.js';
import { UPDATES } from './updates/tokens.js';
import { VoiceController } from './voice/api/voice.controller.js';
import type { VoiceApi } from './voice/application/voice.service.js';
import { VOICE } from './voice/tokens.js';
import { ApprovalsController } from './approvals/api/approvals.controller.js';
import type { ApprovalsApi } from './approvals/application/approval.service.js';
import { APPROVALS } from './approvals/tokens.js';
import { ActivityController } from './activity/api/activity.controller.js';
import type { ActivityLog } from './activity/domain/activity.js';
import { ACTIVITY } from './activity/tokens.js';
import { SecretsController } from './secrets/api/secrets.controller.js';
import type { SecretsMode } from './secrets/domain/secret-store.js';
import { SECRETS_MODE } from './secrets/tokens.js';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

export interface AppDeps {
  readonly runner: TurnRunner;
  readonly conversations: ConversationApi;
  readonly catalog: CatalogApi;
  readonly memory: MemoryApi;
  readonly tools: ToolsApi;
  readonly packs: PacksApi;
  readonly updates: UpdatesApi;
  readonly voice: VoiceApi;
  readonly approvals: ApprovalsApi;
  readonly activity: ActivityLog;
  /** Extra readiness checks (database, model runtime, ...). */
  readonly checks?: readonly ReadinessCheck[];
  /** Result of the startup secret-store check; absent means normal. */
  readonly secretsMode?: SecretsMode;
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
    controllers: [
      HealthController,
      SessionController,
      ConversationController,
      ConversationsController,
      CatalogController,
      SecretsController,
      MemoryController,
      ToolsController,
      ApprovedCallController,
      PacksController,
      UpdatesController,
      VoiceController,
      ApprovalsController,
      ActivityController,
    ],
    providers: [
      { provide: APP_CONFIG, useValue: config },
      { provide: LOGGER, useValue: logger },
      { provide: READINESS_CHECKS, useValue: [bindingCheck, ...(deps.checks ?? [])] },
      { provide: TURN_RUNNER, useValue: deps.runner },
      { provide: CONVERSATIONS, useValue: deps.conversations },
      { provide: CATALOG, useValue: deps.catalog },
      { provide: MEMORY, useValue: deps.memory },
      { provide: TOOLS, useValue: deps.tools },
      { provide: PACKS, useValue: deps.packs },
      { provide: UPDATES, useValue: deps.updates },
      { provide: VOICE, useValue: deps.voice },
      { provide: APPROVALS, useValue: deps.approvals },
      { provide: ACTIVITY, useValue: deps.activity },
      { provide: ACTIVE_TURNS, useValue: new ActiveTurns() },
      { provide: ORIGIN_POLICY, useValue: policy },
      { provide: SECRETS_MODE, useValue: deps.secretsMode ?? 'normal' },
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
