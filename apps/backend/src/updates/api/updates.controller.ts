import { Controller, Headers, HttpCode, Inject, Post } from '@nestjs/common';
import { requireIdempotencyKey } from '../../common/idempotency.js';
import { ActiveTurns } from '../../conversation/application/turn-runner.js';
import { ACTIVE_TURNS } from '../../conversation/tokens.js';
import type { UpdatesApi } from '../application/update-preflight.js';
import { UPDATES } from '../tokens.js';

const PREFLIGHT_TIMEOUT_MS = 12 * 60_000;

/** The desktop shell calls this after the user approved an update, before installing it. */
@Controller('api/updates')
export class UpdatesController {
  constructor(
    @Inject(UPDATES) private readonly updates: UpdatesApi,
    @Inject(ACTIVE_TURNS) private readonly active: ActiveTurns,
  ) {}

  @Post('preflight')
  @HttpCode(200)
  preflight(@Headers('idempotency-key') key: string | undefined): Promise<{ snapshotAt: string }> {
    requireIdempotencyKey(key);
    return this.updates.preflight(
      () => this.active.count(),
      AbortSignal.timeout(PREFLIGHT_TIMEOUT_MS),
    );
  }
}
