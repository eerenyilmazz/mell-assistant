import type {
  CreateModelRequest,
  CreateProviderRequest,
  ModelResponse,
  SpendSummary,
  Profile,
  ProviderResponse,
  UsageSummary,
} from '@mell/contracts';
import type { ProviderConfig } from '../../ai/domain/ports.js';

/** Persistence port of the catalog: profiles, providers, models and usage. */
export interface CatalogRepository {
  profiles(): Promise<Profile[]>;
  providers(): Promise<ProviderResponse[]>;
  /** Returns the stored provider and the config the gateway needs (with the key reference). */
  createProvider(
    input: CreateProviderRequest,
  ): Promise<{ response: ProviderResponse; config: ProviderConfig }>;
  /** Points the provider at a secret-store entry (or none). Undefined: no such provider. */
  setKeyRef(id: string, keyRef: string | null): Promise<ProviderConfig | undefined>;
  /** False: no such provider. */
  setCap(id: string, capUsd: number | null): Promise<boolean>;
  spend(): Promise<SpendSummary[]>;
  models(): Promise<ModelResponse[]>;
  /** Undefined when the provider does not exist. */
  createModel(input: CreateModelRequest): Promise<ModelResponse | undefined>;
  usage(): Promise<UsageSummary[]>;
}
