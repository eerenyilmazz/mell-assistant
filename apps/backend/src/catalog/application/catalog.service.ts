import type {
  CreateModelRequest,
  CreateProviderRequest,
  ModelResponse,
  Profile,
  ProviderResponse,
  UsageSummary,
} from '@mell/contracts';
import type { ProviderConfig } from '../../ai/domain/ports.js';
import { ApiError } from '../../common/api-error.js';
import type { CatalogRepository } from '../domain/catalog.js';

/** What the HTTP layer needs from the catalog. */
export interface CatalogApi {
  profiles(): Promise<Profile[]>;
  providers(): Promise<ProviderResponse[]>;
  createProvider(input: CreateProviderRequest): Promise<ProviderResponse>;
  models(): Promise<ModelResponse[]>;
  createModel(input: CreateModelRequest): Promise<ModelResponse>;
  usage(): Promise<UsageSummary[]>;
}

export class CatalogService implements CatalogApi {
  /** `onProvider` keeps the running model gateway in step with the table. */
  constructor(
    private readonly repo: CatalogRepository,
    private readonly onProvider: (provider: ProviderConfig) => void,
  ) {}

  profiles(): Promise<Profile[]> {
    return this.repo.profiles();
  }

  providers(): Promise<ProviderResponse[]> {
    return this.repo.providers();
  }

  async createProvider(input: CreateProviderRequest): Promise<ProviderResponse> {
    const { response, config } = await this.repo.createProvider(input);
    this.onProvider(config);
    return response;
  }

  models(): Promise<ModelResponse[]> {
    return this.repo.models();
  }

  async createModel(input: CreateModelRequest): Promise<ModelResponse> {
    const model = await this.repo.createModel(input);
    if (model === undefined) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Unknown provider.', [
        { field: 'providerId', message: 'no such provider' },
      ]);
    }
    return model;
  }

  usage(): Promise<UsageSummary[]> {
    return this.repo.usage();
  }
}
