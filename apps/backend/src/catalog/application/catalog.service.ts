import type {
  CreateModelRequest,
  CreateProviderRequest,
  ModelResponse,
  Profile,
  ProviderResponse,
  SpendSummary,
  UsageSummary,
} from '@mell/contracts';
import type { ProviderConfig } from '../../ai/domain/ports.js';
import { ApiError } from '../../common/api-error.js';
import type { SecretStorePort } from '../../secrets/domain/secret-store.js';
import type { CatalogRepository } from '../domain/catalog.js';

/** What the HTTP layer needs from the catalog. */
export interface CatalogApi {
  profiles(): Promise<Profile[]>;
  providers(): Promise<ProviderResponse[]>;
  createProvider(input: CreateProviderRequest): Promise<ProviderResponse>;
  setProviderKey(id: string, key: string): Promise<void>;
  deleteProviderKey(id: string): Promise<void>;
  setProviderCap(id: string, capUsd: number | null): Promise<void>;
  spend(): Promise<SpendSummary[]>;
  models(): Promise<ModelResponse[]>;
  createModel(input: CreateModelRequest): Promise<ModelResponse>;
  usage(): Promise<UsageSummary[]>;
}

export class CatalogService implements CatalogApi {
  /** `onProvider` keeps the running model gateway in step with the table. */
  constructor(
    private readonly repo: CatalogRepository,
    private readonly onProvider: (provider: ProviderConfig) => void,
    private readonly secrets?: SecretStorePort,
  ) {}

  /** The key goes to the secret store only; the database keeps a reference (secrets.md 1). */
  async setProviderKey(id: string, key: string): Promise<void> {
    const secrets = this.requireSecrets();
    const ref = `mell-provider-${id}`;
    if ((await this.repo.providers()).every((p) => p.id !== id)) {
      throw new ApiError(404, 'NOT_FOUND', 'No such provider.');
    }
    await secrets.set(ref, key);
    const config = await this.repo.setKeyRef(id, ref);
    if (config !== undefined) this.onProvider(config);
  }

  async deleteProviderKey(id: string): Promise<void> {
    const secrets = this.requireSecrets();
    const config = await this.repo.setKeyRef(id, null);
    if (config === undefined) throw new ApiError(404, 'NOT_FOUND', 'No such provider.');
    await secrets.delete(`mell-provider-${id}`);
    this.onProvider(config);
  }

  async setProviderCap(id: string, capUsd: number | null): Promise<void> {
    if (!(await this.repo.setCap(id, capUsd))) {
      throw new ApiError(404, 'NOT_FOUND', 'No such provider.');
    }
  }

  spend(): Promise<SpendSummary[]> {
    return this.repo.spend();
  }

  private requireSecrets(): SecretStorePort {
    if (this.secrets === undefined) {
      throw new ApiError(503, 'DEGRADED_MODE', 'The secret store is unavailable; unlock it first.');
    }
    return this.secrets;
  }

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
