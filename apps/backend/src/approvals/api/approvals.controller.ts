import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApprovalDecisionRequest, type ApprovalResponse } from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import { parseBody, requireIdempotencyKey, UUID } from '../../common/idempotency.js';
import type { ApprovalsApi } from '../application/approval.service.js';
import { APPROVALS } from '../tokens.js';

@Controller('api/approvals')
export class ApprovalsController {
  constructor(@Inject(APPROVALS) private readonly approvals: ApprovalsApi) {}

  @Get('pending')
  async pending(): Promise<{ items: ApprovalResponse[] }> {
    return { items: await this.approvals.pending() };
  }

  @Post(':id/decision')
  @HttpCode(200)
  decide(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<ApprovalResponse> {
    requireIdempotencyKey(key);
    if (!UUID.test(id)) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'id must be a UUID.', [
        { field: 'id', message: 'required UUID' },
      ]);
    }
    return this.approvals.decide(id, parseBody(ApprovalDecisionRequest, body).decision);
  }
}
