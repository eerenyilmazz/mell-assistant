import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Put,
  Query,
} from '@nestjs/common';
import { PackStateRequest, type PackResponse } from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import { UUID, parseBody, requireIdempotencyKey } from '../../common/idempotency.js';
import type { PacksApi } from '../application/pack.service.js';
import { PACKS } from '../tokens.js';

const NAME = /^[a-z][a-z0-9-]{1,40}$/;

@Controller('api/packs')
export class PacksController {
  constructor(@Inject(PACKS) private readonly packs: PacksApi) {}

  /** The packs with one profile's choices (ADR 0019). */
  @Get()
  async list(@Query('profileId') profileId?: string): Promise<{ items: PackResponse[] }> {
    if (profileId === undefined || !UUID.test(profileId)) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'profileId is required.', [
        { field: 'profileId', message: 'required UUID' },
      ]);
    }
    return { items: await this.packs.list(profileId) };
  }

  /** Turning a pack off removes its tools for the next call, in the same turn (PLAN 15, Phase 3). */
  @Put(':name/state')
  @HttpCode(200)
  setState(
    @Param('name') name: string,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<PackResponse> {
    requireIdempotencyKey(key);
    if (!NAME.test(name)) throw new ApiError(404, 'NOT_FOUND');
    const req = parseBody(PackStateRequest, body);
    return this.packs.setState(req.profileId, name, req.enabled, req.preApproved);
  }
}
