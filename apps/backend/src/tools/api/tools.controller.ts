import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { DefinitionApprovalRequest, type ToolResponse } from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import { parseBody, requireIdempotencyKey, UUID } from '../../common/idempotency.js';
import type { ToolsApi } from '../application/tool-catalog.js';
import { TOOLS } from '../tokens.js';

@Controller('api/tools')
export class ToolsController {
  constructor(@Inject(TOOLS) private readonly tools: ToolsApi) {}

  @Get()
  async list(): Promise<{ items: ToolResponse[] }> {
    return { items: await this.tools.list() };
  }

  @Post(':id/definition-approval')
  @HttpCode(200)
  approve(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<ToolResponse> {
    requireIdempotencyKey(key);
    if (!UUID.test(id)) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'id must be a UUID.', [
        { field: 'id', message: 'required UUID' },
      ]);
    }
    return this.tools.approve(id, parseBody(DefinitionApprovalRequest, body).hash);
  }
}
