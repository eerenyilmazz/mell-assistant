import { Controller, Get, HttpException, HttpStatus, Inject } from '@nestjs/common';
import { READINESS_CHECKS, type ReadinessCheck } from '../readiness.js';
import { LOGGER } from '../../common/tokens.js';
import type { Logger } from 'pino';

@Controller('api')
export class HealthController {
  constructor(
    @Inject(READINESS_CHECKS) private readonly checks: ReadinessCheck[],
    @Inject(LOGGER) private readonly log: Logger,
  ) {}

  /** Liveness: the process is up. No data. */
  @Get('health')
  health(): { status: 'UP' } {
    return { status: 'UP' };
  }

  /**
   * Readiness: every check must pass; a failure means not ready, never "run anyway".
   * The failing check names go to the log only: this endpoint is unauthenticated until P0-09.
   */
  @Get('ready')
  async ready(): Promise<{ status: 'READY' }> {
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
      throw new HttpException({ code: 'NOT_READY' }, HttpStatus.SERVICE_UNAVAILABLE);
    }
    return { status: 'READY' };
  }
}
