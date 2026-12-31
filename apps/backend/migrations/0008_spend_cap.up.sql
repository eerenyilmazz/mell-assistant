-- Spend cap (PLAN 12.7): a monthly cap per cloud provider and prices per model. A paid provider
-- with no cap, or a paid model with no prices, is refused (fail closed).
ALTER TABLE ai_providers ADD COLUMN monthly_cap_usd numeric(10, 2) CHECK (monthly_cap_usd >= 0);
ALTER TABLE ai_models
  ADD COLUMN input_usd_per_mtok numeric(10, 4) CHECK (input_usd_per_mtok >= 0),
  ADD COLUMN output_usd_per_mtok numeric(10, 4) CHECK (output_usd_per_mtok >= 0);
CREATE INDEX model_usage_logs_time ON model_usage_logs (created_at);
