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
  Put,
} from '@nestjs/common';
import {
  CreateModelRequest,
  CreateProviderRequest,
  ProviderCapRequest,
  ProviderKeyRequest,
  type SpendSummary,
  type ModelResponse,
  type Profile,
  type ProviderResponse,
  type UsageSummary,
} from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import { UUID, parseBody, requireIdempotencyKey } from '../../common/idempotency.js';
import type { CatalogApi } from '../application/catalog.service.js';
import { CATALOG } from '../tokens.js';

@Controller('api')
export class CatalogController {
  constructor(@Inject(CATALOG) private readonly catalog: CatalogApi) {}

  @Get('profiles')
  async profiles(): Promise<{ items: Profile[] }> {
    return { items: await this.catalog.profiles() };
  }

  @Get('ai/providers')
  async providers(): Promise<{ items: ProviderResponse[] }> {
    return { items: await this.catalog.providers() };
  }

  @Post('ai/providers')
  @HttpCode(201)
  createProvider(
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<ProviderResponse> {
    requireIdempotencyKey(key);
    return this.catalog.createProvider(parseBody(CreateProviderRequest, body));
  }

  @Put('ai/providers/:id/key')
  @HttpCode(204)
  async setKey(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<void> {
    requireIdempotencyKey(key);
    if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND');
    await this.catalog.setProviderKey(id, parseBody(ProviderKeyRequest, body).key);
  }

  @Delete('ai/providers/:id/key')
  @HttpCode(204)
  async deleteKey(@Param('id') id: string): Promise<void> {
    if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND');
    await this.catalog.deleteProviderKey(id);
  }

  @Put('ai/providers/:id/cap')
  @HttpCode(204)
  async setCap(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<void> {
    requireIdempotencyKey(key);
    if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND');
    await this.catalog.setProviderCap(id, parseBody(ProviderCapRequest, body).monthlyCapUsd);
  }

  @Get('ai/spend')
  async spend(): Promise<{ items: SpendSummary[] }> {
    return { items: await this.catalog.spend() };
  }

  @Get('ai/models')
  async models(): Promise<{ items: ModelResponse[] }> {
    return { items: await this.catalog.models() };
  }

  @Post('ai/models')
  @HttpCode(201)
  createModel(
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<ModelResponse> {
    requireIdempotencyKey(key);
    return this.catalog.createModel(parseBody(CreateModelRequest, body));
  }

  @Get('ai/usage')
  async usage(): Promise<{ items: UsageSummary[] }> {
    return { items: await this.catalog.usage() };
  }
}
