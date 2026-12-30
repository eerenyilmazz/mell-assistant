import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  CreateMemoryEntryRequest,
  CreateMemoryScopeRequest,
  SupersedeMemoryEntryRequest,
  type MemoryEntryResponse,
  type MemoryScopeResponse,
} from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import { parseBody, requireIdempotencyKey, UUID } from '../../common/idempotency.js';
import type { MemoryApi } from '../application/memory.service.js';
import { MEMORY } from '../tokens.js';

const uuid = (value: string | undefined, field: string): string => {
  if (value === undefined || !UUID.test(value)) {
    throw new ApiError(400, 'VALIDATION_FAILED', `${field} must be a UUID.`, [
      { field, message: 'required UUID' },
    ]);
  }
  return value;
};

@Controller('api/memory')
export class MemoryController {
  constructor(@Inject(MEMORY) private readonly memory: MemoryApi) {}

  @Get('scopes')
  async scopes(@Query('profileId') profileId?: string): Promise<{ items: MemoryScopeResponse[] }> {
    return { items: await this.memory.scopes(uuid(profileId, 'profileId')) };
  }

  @Post('scopes')
  @HttpCode(201)
  createScope(
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MemoryScopeResponse> {
    requireIdempotencyKey(key);
    return this.memory.createScope(parseBody(CreateMemoryScopeRequest, body));
  }

  @Get('entries')
  async entries(
    @Query('profileId') profileId?: string,
    @Query('scopeId') scopeId?: string,
  ): Promise<{ items: MemoryEntryResponse[] }> {
    const scope = scopeId === undefined ? undefined : uuid(scopeId, 'scopeId');
    return { items: await this.memory.entries(uuid(profileId, 'profileId'), scope) };
  }

  @Get('search')
  async search(
    @Query('profileId') profileId?: string,
    @Query('scopeId') scopeId?: string,
    @Query('q') q?: string,
  ): Promise<{ items: MemoryEntryResponse[] }> {
    if (q === undefined || q.trim() === '' || q.length > 500) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'q must be 1 to 500 characters.', [
        { field: 'q', message: 'required' },
      ]);
    }
    const scope = scopeId === undefined ? undefined : uuid(scopeId, 'scopeId');
    return { items: await this.memory.search(uuid(profileId, 'profileId'), scope, q) };
  }

  @Post('entries')
  @HttpCode(201)
  create(
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MemoryEntryResponse> {
    requireIdempotencyKey(key);
    return this.memory.create(parseBody(CreateMemoryEntryRequest, body));
  }

  @Post('entries/:id/supersession')
  @HttpCode(201)
  supersede(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MemoryEntryResponse> {
    requireIdempotencyKey(key);
    return this.memory.supersede(
      uuid(id, 'id'),
      parseBody(SupersedeMemoryEntryRequest, body).content,
    );
  }

  @Delete('entries/:id')
  @HttpCode(204)
  async remove(@Param('id') id: string): Promise<void> {
    await this.memory.remove(uuid(id, 'id'));
  }
}
