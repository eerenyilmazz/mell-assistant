import type { Pool } from 'pg';
import type {
  CreateModelRequest,
  CreateProviderRequest,
  ModelResponse,
  Profile,
  ProviderResponse,
  UsageSummary,
} from '@mell/contracts';
import type { ProviderConfig } from '../../ai/domain/ports.js';
import type { CatalogRepository } from '../domain/catalog.js';

interface ProviderRow {
  id: string;
  adapter: ProviderResponse['adapter'];
  base_url: string;
  key_ref: string | null;
  cost_tier: ProviderResponse['costTier'];
  data_tier: ProviderResponse['dataTier'];
  terms_checked_at: string | null;
  enabled: boolean;
}

const PROVIDER_COLUMNS =
  "id, adapter, base_url, key_ref, cost_tier, data_tier, to_char(terms_checked_at, 'YYYY-MM-DD') AS terms_checked_at, enabled";

const toResponse = (r: ProviderRow): ProviderResponse => ({
  id: r.id,
  adapter: r.adapter,
  baseUrl: r.base_url,
  costTier: r.cost_tier,
  dataTier: r.data_tier,
  termsCheckedAt: r.terms_checked_at,
  enabled: r.enabled,
  hasKey: r.key_ref !== null,
});

const toConfig = (r: ProviderRow): ProviderConfig => ({
  id: r.id,
  adapter: r.adapter,
  baseUrl: r.base_url,
  ...(r.key_ref === null ? {} : { keyRef: r.key_ref }),
  costTier: r.cost_tier,
  dataTier: r.data_tier,
  workAllowed: false,
  enabled: r.enabled,
});

export class PgCatalogRepository implements CatalogRepository {
  constructor(private readonly pool: Pool) {}

  async profiles(): Promise<Profile[]> {
    const { rows } = await this.pool.query<Profile>(
      'SELECT id, name FROM profiles ORDER BY created_at',
    );
    return rows;
  }

  async providers(): Promise<ProviderResponse[]> {
    const { rows } = await this.pool.query<ProviderRow>(
      `SELECT ${PROVIDER_COLUMNS} FROM ai_providers ORDER BY id`,
    );
    return rows.map(toResponse);
  }

  async createProvider(input: CreateProviderRequest) {
    const { rows } = await this.pool.query<ProviderRow>(
      `INSERT INTO ai_providers (adapter, base_url, key_ref, cost_tier, data_tier, terms_checked_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${PROVIDER_COLUMNS}`,
      [
        input.adapter,
        input.baseUrl,
        input.keyRef ?? null,
        input.costTier,
        input.dataTier,
        input.termsCheckedAt ?? null,
      ],
    );
    const row = rows[0];
    if (row === undefined) throw new Error('provider insert returned no row');
    return { response: toResponse(row), config: toConfig(row) };
  }

  async setKeyRef(id: string, keyRef: string | null): Promise<ProviderConfig | undefined> {
    const { rows } = await this.pool.query<ProviderRow>(
      `UPDATE ai_providers SET key_ref = $2 WHERE id = $1 RETURNING ${PROVIDER_COLUMNS}`,
      [id, keyRef],
    );
    const row = rows[0];
    return row === undefined ? undefined : toConfig(row);
  }

  async models(): Promise<ModelResponse[]> {
    const { rows } = await this.pool.query<{
      id: string;
      provider_id: string;
      name: string;
      context_length: number | null;
      tools_supported: boolean;
      enabled: boolean;
      cost_tier: ModelResponse['costTier'];
      data_tier: ModelResponse['dataTier'];
    }>(
      `SELECT m.id, m.provider_id, m.name, m.context_length, m.tools_supported, m.enabled,
              p.cost_tier, p.data_tier
         FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id ORDER BY p.id, m.name`,
    );
    return rows.map((r) => ({
      id: r.id,
      providerId: r.provider_id,
      name: r.name,
      contextLength: r.context_length,
      toolsSupported: r.tools_supported,
      enabled: r.enabled,
      costTier: r.cost_tier,
      dataTier: r.data_tier,
    }));
  }

  async createModel(input: CreateModelRequest): Promise<ModelResponse | undefined> {
    const { rows } = await this.pool.query<{ id: string }>(
      `INSERT INTO ai_models (provider_id, name, context_length, tools_supported)
       SELECT id, $2, $3, $4 FROM ai_providers WHERE id = $1
       ON CONFLICT (provider_id, name) DO UPDATE SET context_length = EXCLUDED.context_length,
         tools_supported = EXCLUDED.tools_supported
       RETURNING id`,
      [input.providerId, input.name, input.contextLength ?? null, input.toolsSupported],
    );
    const id = rows[0]?.id;
    if (id === undefined) return undefined;
    return (await this.models()).find((m) => m.id === id);
  }

  async usage(): Promise<UsageSummary[]> {
    const { rows } = await this.pool.query<{
      model_id: string;
      calls: string;
      input_tokens: string;
      output_tokens: string;
    }>(
      `SELECT model_id, count(*) AS calls, sum(input_tokens) AS input_tokens, sum(output_tokens) AS output_tokens
         FROM model_usage_logs GROUP BY model_id ORDER BY model_id`,
    );
    return rows.map((r) => ({
      modelId: r.model_id,
      calls: Number(r.calls),
      inputTokens: Number(r.input_tokens),
      outputTokens: Number(r.output_tokens),
    }));
  }
}
