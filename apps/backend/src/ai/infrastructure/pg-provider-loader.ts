import type { Pool } from 'pg';
import type { Adapter, ProviderConfig } from '../domain/ports.js';
import { DATA_TIERS, type DataTier } from '../domain/data-tier.js';

interface Row {
  id: string;
  adapter: Adapter;
  base_url: string;
  key_ref: string | null;
  cost_tier: 'free' | 'paid';
  data_tier: string;
  enabled: boolean;
}

/**
 * Providers are configuration in the `ai_providers` table (ADR 0022). An unrecognised data tier
 * is treated as `unknown`, the strictest. Work-profile access is off until profile policy exists.
 */
export async function loadProviders(pool: Pool): Promise<ProviderConfig[]> {
  const { rows } = await pool.query<Row>(
    'SELECT id, adapter, base_url, key_ref, cost_tier, data_tier, enabled FROM ai_providers',
  );
  return rows.map((r) => ({
    id: r.id,
    adapter: r.adapter,
    baseUrl: r.base_url,
    ...(r.key_ref === null ? {} : { keyRef: r.key_ref }),
    costTier: r.cost_tier,
    dataTier: (DATA_TIERS as readonly string[]).includes(r.data_tier)
      ? (r.data_tier as DataTier)
      : 'unknown',
    workAllowed: false,
    enabled: r.enabled,
  }));
}
