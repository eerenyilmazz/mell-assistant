import { Controller, Get, Inject } from '@nestjs/common';
import type { HealthResponse, ReadyResponse } from '@mell/contracts';
import type { Logger } from 'pino';
import { ApiError } from '../../common/api-error.js';
import { LOGGER } from '../../common/tokens.js';
import { Public } from '../../security/api/public.decorator.js';
import { READINESS_CHECKS, type ReadinessCheck } from '../readiness.js';

@Controller('api')
export class HealthController {
  constructor(
    @Inject(READINESS_CHECKS) private readonly checks: ReadinessCheck[],
    @Inject(LOGGER) private readonly log: Logger,
  ) {}

  /** Liveness: the process is up. Unauthenticated, no data. */
  @Public()
  @Get('health')
  health(): HealthResponse {
    return { status: 'UP' };
  }

  /** Readiness: every check must pass; a failure means not ready, never "run anyway". Needs a session. */
  @Get('ready')
  async ready(): Promise<ReadyResponse> {
    const failed: string[] = [];
    for (const check of this.checks) {
      try {
        await check.run();
      } catch {
        failed.push(check.name);
      }
    }
    if (failed.length > 0) {
      this.log.warn({ failed, errorCode: 'NOT_READY' }, 'readiness failed');
      throw new ApiError(503, 'NOT_READY', `Not ready: ${failed.join(', ')}`);
    }
    return { status: 'READY' };
  }
}
