import type { Pool } from 'pg';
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
import type { CatalogRepository } from '../domain/catalog.js';
import { MONTH_SPEND } from './pg-spend-guard.js';

interface ProviderRow {
  id: string;
  adapter: ProviderResponse['adapter'];
  base_url: string;
  key_ref: string | null;
  cost_tier: ProviderResponse['costTier'];
  data_tier: ProviderResponse['dataTier'];
  terms_checked_at: string | null;
  enabled: boolean;
  monthly_cap_usd: string | null;
}

const PROVIDER_COLUMNS =
  "id, adapter, base_url, key_ref, cost_tier, data_tier, to_char(terms_checked_at, 'YYYY-MM-DD') AS terms_checked_at, enabled, monthly_cap_usd";

const toResponse = (r: ProviderRow): ProviderResponse => ({
  id: r.id,
  adapter: r.adapter,
  baseUrl: r.base_url,
  costTier: r.cost_tier,
  dataTier: r.data_tier,
  termsCheckedAt: r.terms_checked_at,
  enabled: r.enabled,
  hasKey: r.key_ref !== null,
  monthlyCapUsd: r.monthly_cap_usd === null ? null : Number(r.monthly_cap_usd),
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
      input_usd_per_mtok: string | null;
      output_usd_per_mtok: string | null;
    }>(
      `SELECT m.id, m.provider_id, m.name, m.context_length, m.tools_supported, m.enabled,
              p.cost_tier, p.data_tier, m.input_usd_per_mtok, m.output_usd_per_mtok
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
      inputUsdPerMTok: r.input_usd_per_mtok === null ? null : Number(r.input_usd_per_mtok),
      outputUsdPerMTok: r.output_usd_per_mtok === null ? null : Number(r.output_usd_per_mtok),
    }));
  }

  async createModel(input: CreateModelRequest): Promise<ModelResponse | undefined> {
    const { rows } = await this.pool.query<{ id: string }>(
      `INSERT INTO ai_models (provider_id, name, context_length, tools_supported, input_usd_per_mtok, output_usd_per_mtok)
       SELECT id, $2, $3, $4, $5, $6 FROM ai_providers WHERE id = $1
       ON CONFLICT (provider_id, name) DO UPDATE SET context_length = EXCLUDED.context_length,
         tools_supported = EXCLUDED.tools_supported,
         input_usd_per_mtok = coalesce(EXCLUDED.input_usd_per_mtok, ai_models.input_usd_per_mtok),
         output_usd_per_mtok = coalesce(EXCLUDED.output_usd_per_mtok, ai_models.output_usd_per_mtok)
       RETURNING id`,
      [
        input.providerId,
        input.name,
        input.contextLength ?? null,
        input.toolsSupported,
        input.inputUsdPerMTok ?? null,
        input.outputUsdPerMTok ?? null,
      ],
    );
    const id = rows[0]?.id;
    if (id === undefined) return undefined;
    return (await this.models()).find((m) => m.id === id);
  }

  async setCap(id: string, capUsd: number | null): Promise<boolean> {
    const res = await this.pool.query(
      'UPDATE ai_providers SET monthly_cap_usd = $2 WHERE id = $1',
      [id, capUsd],
    );
    return res.rowCount === 1;
  }

  async spend(): Promise<SpendSummary[]> {
    const { rows } = await this.pool.query<{ id: string; spent: string; cap: string | null }>(
      `SELECT p.id, ${MONTH_SPEND} AS spent, p.monthly_cap_usd AS cap FROM ai_providers p ORDER BY p.id`,
    );
    return rows.map((r) => ({
      providerId: r.id,
      monthUsd: Number(r.spent),
      capUsd: r.cap === null ? null : Number(r.cap),
    }));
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
