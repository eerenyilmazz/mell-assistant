import { Controller, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import type { ApprovedCallResponse } from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import { requireIdempotencyKey, UUID } from '../../common/idempotency.js';
import type { ToolsApi } from '../application/tool-catalog.js';
import { TOOLS } from '../tokens.js';

const RUN_TIMEOUT_MS = 30_000;

/** Runs the call an approval was given for (PLAN 9.4): once, after the binding is re-checked. */
@Controller('api/approvals')
export class ApprovedCallController {
  constructor(@Inject(TOOLS) private readonly tools: ToolsApi) {}

  @Post(':id/execution')
  @HttpCode(200)
  run(
    @Param('id') id: string,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<ApprovedCallResponse> {
    requireIdempotencyKey(key);
    if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND');
    return this.tools.runApproved(id, AbortSignal.timeout(RUN_TIMEOUT_MS));
  }
}
