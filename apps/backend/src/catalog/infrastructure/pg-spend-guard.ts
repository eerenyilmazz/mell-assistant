import type pg from 'pg';
import type { SpendGuard } from '../../conversation/domain/turn.js';

/** Spend this calendar month (UTC) per provider `p`, from the recorded usage costs. */
export const MONTH_SPEND = `(SELECT coalesce(sum(l.cost), 0) FROM model_usage_logs l
   JOIN ai_models mm ON mm.id = l.model_id
  WHERE mm.provider_id = p.id AND l.created_at >= date_trunc('month', now() AT TIME ZONE 'UTC'))`;

/** Fails closed: a paid provider needs a cap and the model needs prices before any call. */
export class PgSpendGuard implements SpendGuard {
  constructor(private readonly pool: pg.Pool) {}

  async refusal(providerId: string, modelId: string): Promise<string | null> {
    const { rows } = await this.pool.query<{
      cost_tier: 'free' | 'paid';
      cap: string | null;
      input_price: string | null;
      output_price: string | null;
      spent: string;
    }>(
      `SELECT p.cost_tier, p.monthly_cap_usd AS cap,
              m.input_usd_per_mtok AS input_price, m.output_usd_per_mtok AS output_price,
              ${MONTH_SPEND} AS spent
         FROM ai_providers p JOIN ai_models m ON m.provider_id = p.id
        WHERE p.id = $1 AND m.id = $2`,
      [providerId, modelId],
    );
    const r = rows[0];
    if (r === undefined) return 'Unknown provider or model.';
    if (r.cost_tier === 'free') return null;
    if (r.cap === null) return 'Set a monthly spend cap for this provider first (Model providers).';
    if (r.input_price === null || r.output_price === null) {
      return 'Set the prices of this model first, so its cost can be counted.';
    }
    if (Number(r.spent) >= Number(r.cap)) {
      return `The monthly cap of $${Number(r.cap).toFixed(2)} for this provider is reached.`;
    }
    return null;
  }
}
